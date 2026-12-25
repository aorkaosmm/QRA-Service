// 경매장 실서버 연결: 매물 목록 · 사기 · 올리기 · 취소 · 정산(팔린 것 받기 · 기간 끝난 것 회수)
// 서버에서 먼저 처리하고, 성공하면 그 결과를 게임 저장에 반영한다(ctx.act).

const COLS = 'id,seller,seller_name,kind,item,gem,qty,name,level,rarity,slot,price,value,created_at,expires_at';

/** 필터 → 서버 조회 조건 (kind · 부위 · 무기 종류 · 등급 · 레벨 · 직업이 쓰는 무기 · 이름 · 정렬) */
export function marketQuery(f = {}) {
  const q = [];
  const and = [];
  // 무기 종류가 안 적힌 옛 장비는 검
  const weapon = (w) => (w === 'sword' ? 'or(item->>weaponType.eq.sword,item->>weaponType.is.null)' : `item->>weaponType.eq.${w}`);
  const W = ['sword', 'bow', 'gun', 'staff'];
  if (f.cat === 'gem') q.push('kind=eq.gem');
  else if (W.includes(f.cat)) { q.push('slot=eq.weapon'); and.push(weapon(f.cat)); }
  else if (['helmet', 'armor', 'cape'].includes(f.cat)) q.push(`slot=eq.${f.cat}`);
  if (f.cat !== 'gem') {
    if (/^[a-z]+$/.test(f.rarity || '') && f.rarity !== 'all') q.push(`rarity=eq.${f.rarity}`);
    if (f.min || f.max) q.push('kind=eq.item');
    if (f.min) q.push(`level=gte.${Math.floor(f.min)}`);
    if (f.max) q.push(`level=lte.${Math.floor(f.max)}`);
    if (W.includes(f.job)) and.push(`or(slot.is.null,slot.neq.weapon,${weapon(f.job)})`);
    let name = String(f.q || '').replace(/["\\()*%,_]/g, '').trim();
    if (name && typeof window !== 'undefined' && window.CalendaSearchKo) name = window.CalendaSearchKo(name); // 영어로 친 이름 → 서버에 있는 한국어 이름
    if (name) and.push(`or(kind.eq.gem,name.ilike."*${name}*")`);
  }
  if (and.length) q.push(`and=${encodeURIComponent(`(${and.join(',')})`)}`);
  q.push(`order=${f.sort === '-price' ? 'price.desc' : f.sort === 'level' ? 'level.desc,price.asc' : 'price.asc'}`);
  return `&${q.join('&')}`;
}

export class MarketError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

/**
 * @param {{ cloud: object, ctx: object }} deps cloud = createCloudAuth 결과, ctx = 위젯 컨텍스트(act · state · session)
 */
export function createMarket({ cloud, ctx }) {
  const me = () => (ctx.session && ctx.session.uid) || (cloud.session && cloud.session() && cloud.session().uid) || null;
  const rpc = (fn, body) => cloud.rest(`/rest/v1/rpc/${fn}`, { method: 'POST', body });
  let reconciling = null;

  return {
    /** 지금 팔고 있는 매물 (내 것 제외). 조건(f)은 서버에서 거른다: 한 번에 200개까지만 오기 때문 */
    async listOpen(f = {}) {
      const now = new Date().toISOString();
      const rows = await cloud.rest(`/rest/v1/market_listings?select=${COLS}&status=eq.open&expires_at=gt.${encodeURIComponent(now)}${marketQuery(f)}&limit=200`);
      const uid = me();
      return (Array.isArray(rows) ? rows : []).filter((r) => r.seller !== uid);
    },

    /** 사기: 골드 · 가방을 먼저 확인하고 서버에서 산 뒤 저장에 넣는다 */
    async buy(row) {
      const s = ctx.state;
      if (s.hero.gold < row.price) throw new MarketError('gold', `골드가 부족해요. (${(row.price - s.hero.gold).toLocaleString('ko-KR')}G 더 필요)`);
      const r = await rpc('market_buy', { p_id: row.id, p_buyer_name: s.profile.name || '' });
      if (!r || !r.ok) throw new MarketError(r && r.reason === 'own' ? 'own' : 'gone', r && r.reason === 'own' ? '내가 올린 매물이에요.' : '이미 팔렸거나 내려간 매물이에요.');
      return ctx.act('auction/buy', { listing: r });
    },

    /** 올리기: 저장에서 먼저 빼고(등록비) 서버에 올린다. 서버가 실패하면 물건 · 등록비를 돌려준다 */
    async list(payload) {
      const res = await ctx.act('auction/list', payload);
      if (!res || !res.ok) return res;
      const l = ctx.state.auction.listings[ctx.state.auction.listings.length - 1];
      try {
        const sid = await rpc('market_list', {
          p_kind: l.kind, p_item: l.kind === 'item' ? l.item : null, p_gem: l.kind === 'gem' ? l.gem : null,
          p_qty: l.kind === 'gem' ? l.qty : null, p_price: l.price, p_hours: l.hours,
          p_name: l.kind === 'item' ? l.item.name : `${l.gem} ${l.qty}`, p_seller_name: ctx.state.profile.name || '', p_value: Math.round(l.value || 0),
        });
        await ctx.act('auction/linked', { id: l.id, serverId: sid });
        return res;
      } catch (e) {
        await ctx.act('auction/cancel', { id: l.id, refundFee: true });
        throw new MarketError('server', /too many/.test(`${e && e.message} ${JSON.stringify((e && e.body) || '')}`) ? '경매장에는 10개까지 올릴 수 있어요.' : '서버에 올리지 못했어요. 물건과 등록비를 돌려받았어요.');
      }
    },

    /** 취소: 서버에서 내린 뒤 물건을 돌려받는다 (서버에 없던 매물은 바로) */
    async cancel(localId) {
      const l = ctx.state.auction.listings.find((x) => x.id === localId);
      if (!l) throw new MarketError('gone', '등록한 매물을 찾을 수 없어요.');
      if (!l.serverId) return ctx.act('auction/cancel', { id: l.id, refundFee: true });
      const r = await rpc('market_cancel', { p_id: l.serverId });
      if (r && r.ok) return ctx.act('auction/cancel', { id: l.id, expired: Boolean(r.expired) });
      if (r && r.reason === 'sold') { await this.reconcile(); throw new MarketError('sold', '방금 팔렸어요! 정산함을 확인해 주세요.'); }
      throw new MarketError('gone', '서버에서 매물을 찾을 수 없어요.');
    },

    /** 팔린 내 매물 정산 + 기간이 끝난 내 매물 회수 + 서버에 못 올라간 매물 정리 */
    reconcile() {
      if (reconciling) return reconciling;
      reconciling = (async () => {
        if (!me()) return null;
        const sales = await rpc('market_claim', {});
        if (Array.isArray(sales) && sales.length) await ctx.act('auction/sold', { sales });
        const now = Date.now();
        for (const l of [...ctx.state.auction.listings]) {
          if (!l.serverId && now - (l.createdAt || 0) > 60000) {
            await ctx.act('auction/cancel', { id: l.id, refundFee: true });
          } else if (l.serverId && now >= l.expiresAt) {
            const r = await rpc('market_cancel', { p_id: l.serverId }).catch(() => null);
            if (r && r.ok) await ctx.act('auction/cancel', { id: l.id, expired: true });
          }
        }
        return sales;
      })().finally(() => { reconciling = null; });
      return reconciling;
    },
  };
}
