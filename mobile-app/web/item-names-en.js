// 장비 이름 · 설명을 영어 화면에서만 바꿔 보여 준다.
// 저장과 서버(경매장)에는 늘 한국어 이름이 그대로 남아서, 어느 언어로 만든 장비든 두 언어 모두에서 제대로 보인다.
import { UNIQUES } from '../../desktop/src/core/item-db.js';

const list = (s) => Object.fromEntries(s.trim().split('\n').flatMap((l) => l.split(',')).map((x) => x.trim()).filter(Boolean).map((x) => x.split('=').map((y) => y.trim())));

/** 바탕 · 세트 · 제작 장비 이름의 끝말 */
const BASE = list(`
숏소드=Shortsword, 롱소드=Longsword, 브로드소드=Broadsword, 세이버=Saber, 시미터=Scimitar, 에스톡=Estoc, 카타나=Katana, 바스타드 소드=Bastard Sword, 클레이모어=Claymore, 플랑베르주=Flamberge
단궁=Shortbow, 사냥활=Hunting Bow, 장궁=Longbow, 복합궁=Compound Bow, 각궁=Horn Bow, 반곡궁=Recurve Bow, 전투활=War Bow, 연궁=Swift Bow, 대궁=Greatbow, 뿔활=Antler Bow
화승총=Matchlock, 권총=Pistol, 리볼버=Revolver, 머스킷=Musket, 데린저=Derringer, 카빈=Carbine, 블런더버스=Blunderbuss, 연발총=Repeater, 저격총=Sniper Rifle, 핸드캐논=Hand Cannon
지팡이=Staff, 완드=Wand, 마도봉=Magic Rod, 수정 지팡이=Crystal Staff, 룬 지팡이=Rune Staff, 뼈 완드=Bone Wand, 셉터=Scepter, 별 지팡이=Star Staff, 대마도사의 홀=Archmage's Scepter, 현자의 지팡이=Sage's Staff
가죽 모자=Leather Cap, 두건=Hood, 철모=Iron Cap, 사슬 코이프=Chain Coif, 바이저 투구=Visored Helm, 뿔 투구=Horned Helm, 서클릿=Circlet, 그레이트 헬름=Great Helm, 가면=Mask, 왕관=Crown
누빈 옷=Quilted Coat, 가죽 갑옷=Leather Armor, 사슬 갑옷=Chainmail, 비늘 갑옷=Scale Mail, 브리간딘=Brigandine, 수도사 로브=Monk Robe, 반판금 갑옷=Half Plate, 판금 갑옷=Plate Armor, 마법사 로브=Mage Robe, 용비늘 갑옷=Dragonscale Armor
여행자 망토=Traveler's Cape, 사냥꾼 외투=Hunter's Coat, 비단 망토=Silk Cape, 깃털 망토=Feather Cape, 기사 망토=Knight's Cape, 그림자 망토=Shadow Cape, 마법사 망토=Mage's Cape, 성기사 망토=Paladin's Cape, 왕실 망토=Royal Cape, 날개 망토=Winged Cape
견습 용사의 목검=Trainee's Wooden Sword
단조검=Forged Sword, 합성궁=Composite Bow, 수제총=Handmade Gun, 세공 지팡이=Carved Staff, 단조 투구=Forged Helmet, 맞춤 갑옷=Tailored Armor, 직조 망토=Woven Cape
검=Sword, 활=Bow, 총=Gun, 투구=Helmet, 갑옷=Armor, 갑주=Mail, 망토=Cape, 깃 모자=Feathered Hat, 경갑=Light Armor, 외투=Coat, 모자=Hat, 코트=Coat, 관=Coronet, 로브=Robe, 대검=Greatsword, 대포=Cannon, 무기=Weapon
견습검=Trainee Sword, 기사검=Knight Sword, 영웅검=Hero Sword, 견습활=Trainee Bow, 명궁=Fine Bow, 영웅궁=Hero Bow, 견습총=Trainee Gun, 명총=Fine Gun, 영웅총=Hero Gun, 견습 지팡이=Trainee Staff, 마도 지팡이=Magic Staff, 영웅 지팡이=Hero Staff`);
const MATERIAL = list(`
철=Iron, 강철=Steel, 미스릴=Mithril, 참나무=Oak, 흑단=Ebony, 세계수=World Tree, 청동=Bronze, 오리하르콘=Orichalcum, 물푸레=Ash, 월장석=Moonstone, 성운=Nebula, 정예=Elite, 고대=Ancient`);
const PREFIX = list(`
날 선=Sharp, 예리한=Keen, 서슬 퍼런=Razor-Edged, 잔혹한=Cruel, 무자비한=Merciless, 학살자의=Slaughterer's, 그을린=Scorched, 불타는=Burning, 작열하는=Blazing, 서늘한=Chilly, 얼어붙은=Frozen, 혹한의=Glacial
따끔한=Stinging, 번뜩이는=Flashing, 뇌명의=Thunderous, 거머리=Leeching, 흡혈의=Vampiric, 피에 굶주린=Bloodthirsty, 단단한=Sturdy, 견고한=Solid, 철벽의=Ironclad, 보강된=Reinforced, 강철 같은=Steely, 금강의=Adamant
건강한=Healthy, 강인한=Tough, 거인의=Giant's, 생기 있는=Lively, 활력의=Vigorous, 불사의=Undying, 든든한=Robust, 굳건한=Steadfast, 태산 같은=Mountainous, 사나운=Fierce, 흉포한=Savage, 광폭한=Frenzied
신비한=Mystic, 주문술사의=Spellcaster's, 대마도사의=Archmage's`);
const SUFFIX = list(`
정밀함의=of Precision, 매눈의=of the Hawkeye, 명궁의=of the Master Archer, 파괴의=of Destruction, 파멸의=of Ruin, 종말의=of the End, 신속의=of Swiftness, 질풍의=of the Gale, 섬광의=of Lightning Speed
행운의=of Luck, 복덩이의=of Fortune, 여신의=of the Goddess, 회복의=of Recovery, 재생의=of Renewal, 불사조의=of the Phoenix, 바람의=of the Wind, 그림자의=of Shadows, 유령의=of the Ghost
보물의=of Treasure, 탐험가의=of the Explorer, 약탈자의=of the Raider, 동전의=of Coins, 황금의=of Gold, 왕실 금고의=of the Royal Vault, 사냥의=of Hunting, 거인 사냥의=of Giant Hunting, 용 사냥의=of Dragon Hunting
시간의=of Time, 영겁의=of Eternity, 시공의=of Spacetime, 여행자의=of the Traveler, 방랑자의=of the Wanderer, 순례자의=of the Pilgrim, 먼 곳의=of Distance, 수평선의=of the Horizon, 저 너머의=of the Beyond
배움의=of Learning, 학자의=of the Scholar, 현자의=of the Sage, 사냥감의=of Prey, 포식자의=of the Predator, 아귀의=of Hunger`);
const EPITHET = list(`
잿빛=Ashen, 핏빛=Blood-Red, 달빛=Moonlit, 별빛=Starlit, 서리=Frost, 폭풍=Storm, 황혼=Twilight, 새벽=Dawn, 심연=Abyssal, 칠흑=Pitch-Black, 황금=Golden, 백은=Silver, 흑철=Black Iron, 비취=Jade, 홍옥=Ruby, 청람=Indigo
자수정=Amethyst, 영원=Eternal, 망각=Oblivion, 침묵=Silent, 울부짖는=Howling, 잠든=Sleeping, 깨어난=Awakened, 부서진=Broken, 저주받은=Cursed, 축복받은=Blessed, 굶주린=Hungry, 타오르는=Blazing, 얼어붙은=Frozen, 번개 치는=Thundering
속삭이는=Whispering, 노래하는=Singing, 춤추는=Dancing, 떠도는=Drifting, 잊힌=Forgotten, 버려진=Abandoned, 불멸의=Immortal, 이름 없는=Nameless, 고독한=Lonely, 광기의=Mad, 절망의=Despairing, 희망의=Hopeful, 맹세의=Oathbound, 복수의=Vengeful
심판의=Judging, 구원의=Redeeming, 종말의=Doomsday, 태초의=Primal, 여명의=Daybreak, 황야의=Wildland, 사막의=Desert, 설원의=Snowfield, 화산의=Volcanic, 바다의=Ocean, 하늘의=Sky, 대지의=Earthen, 숲의=Forest, 늪의=Swamp, 유령의=Ghostly
망자의=Dead Man's, 왕의=King's, 여왕의=Queen's, 기사의=Knight's, 방랑자의=Wanderer's, 사냥꾼의=Hunter's, 현자의=Sage's, 광대의=Jester's, 도둑의=Thief's, 순례자의=Pilgrim's, 용의=Dragon's, 늑대의=Wolf's, 까마귀의=Raven's, 뱀의=Serpent's
사자의=Lion's, 독수리의=Eagle's, 거미의=Spider's, 박쥐의=Bat's, 고래의=Whale's, 여우의=Fox's, 곰의=Bear's, 올빼미의=Owl's, 나비의=Butterfly's, 전갈의=Scorpion's, 불나방의=Moth's, 반딧불의=Firefly's, 천둥의=Thunder, 안개의=Misty
그림자의=Shadow, 빛의=Radiant, 피의=Bloody
피=Blood, 재앙=Calamity, 번개=Lightning, 그림자=Shadow, 맹독=Venom, 태양=Sun, 달=Moon, 별=Star, 죽음=Death, 분노=Wrath, 용=Dragon, 늑대=Wolf, 까마귀=Raven, 해골=Skull, 뼈=Bone, 불꽃=Flame, 얼음=Ice, 바람=Wind, 대지=Earth, 강철=Steel
수정=Crystal, 유령=Ghost, 악몽=Nightmare, 저주=Curse, 영혼=Soul, 천둥=Thunder, 안개=Mist, 파멸=Ruin, 고통=Pain, 광기=Madness, 혼돈=Chaos, 여명=Daybreak, 밤=Night, 사냥=Hunt, 전쟁=War`);
const NOUN = list(`
송곳니=Fang, 이빨=Tooth, 칼날=Blade, 맹세=Vow, 단죄=Condemnation, 비명=Scream, 서약=Oath, 결의=Resolve, 손톱=Claw, 가시=Thorn, 낫=Scythe, 심장=Heart, 눈물=Tear, 분노=Wrath, 침묵=Silence, 노래=Song, 약속=Promise, 최후=Last Stand, 첫걸음=First Step, 그림자=Shadow, 불꽃=Flame, 번개=Lightning
절단기=Cleaver, 심판=Judgment, 종말=Doom, 갈망=Craving, 분쇄자=Crusher, 처형자=Executioner
시위=Bowstring, 깃=Plume, 깃털=Feather, 날개=Wing, 속삭임=Whisper, 궤적=Trail, 한숨=Sigh, 바람=Wind, 별똥별=Shooting Star, 눈=Eye, 사냥=Hunt, 추격=Chase, 달=Moon, 휘파람=Whistle, 메아리=Echo, 가지=Branch, 뿔=Horn, 화살촉=Arrowhead, 지평선=Horizon, 숨결=Breath, 파수꾼=Watcher, 고요=Stillness, 사냥꾼=Hunter, 추적자=Tracker, 화살비=Arrow Rain
포효=Roar, 천둥=Thunder, 총성=Gunshot, 종소리=Toll, 탄식=Lament, 최후통첩=Ultimatum, 결투=Duel, 방아쇠=Trigger, 화약=Gunpowder, 연기=Smoke, 굉음=Boom, 경고=Warning, 선고=Verdict, 불씨=Ember, 증언=Testimony, 작별=Farewell, 파열=Rupture
지팡이=Staff, 홀=Scepter, 뿌리=Root, 등불=Lantern, 별=Star, 꿈=Dream, 지혜=Wisdom, 기도=Prayer, 주문=Spell, 수수께끼=Riddle, 촛불=Candle, 나침반=Compass, 열쇠=Key, 서고=Archive, 예언=Prophecy, 잔영=Afterimage, 파문=Ripple, 심지=Wick, 환영=Phantom
왕관=Crown, 관=Coronet, 가면=Mask, 시선=Gaze, 투구=Helm, 후광=Halo, 머리띠=Headband, 기억=Memory, 생각=Thought, 얼굴=Face, 면류관=Diadem, 이마=Brow, 왕좌=Throne, 사색=Musing, 각성=Awakening, 머리=Head, 면갑=Visor
갑주=Mail, 흉갑=Cuirass, 비늘=Scale, 껍질=Shell, 성벽=Rampart, 가죽=Hide, 피부=Skin, 요새=Fortress, 수의=Shroud, 외피=Husk, 방벽=Barrier, 갑각=Carapace, 뼈대=Frame, 보루=Bulwark, 품=Embrace, 의지=Will, 고동=Heartbeat, 등딱지=Tortoiseshell, 망루=Watchtower, 안식처=Haven
망토=Cloak, 장막=Curtain, 외투=Coat, 휘장=Drape, 깃발=Banner, 베일=Veil, 밤=Night, 안개=Mist, 노을=Sunset, 자락=Hem, 물결=Wave, 커튼=Curtain, 어스름=Dusk, 오로라=Aurora, 은하=Galaxy, 흔적=Trace, 여운=Afterglow`);
const HERO = list(`
벨노르=Belnor, 세라딘=Seradin, 토르반=Torvan, 바르크=Bark, 리센=Lysen, 오렐=Orel, 노아르=Noar, 다리엔=Darien, 아스텔=Astel, 루멘=Lumen, 그라샤=Grasha, 데르온=Deron, 미라엘=Mirael, 이소르=Isor, 루크렌=Lucren, 자하르=Zahar, 시엔=Sien, 카산=Kasan, 에스펠=Espel, 로웬=Rowen
테오=Theo, 아이라=Aira, 한솔=Hansol, 다온=Daon, 서린=Seorin, 라온=Raon, 가람=Garam, 누리=Nuri, 해솔=Haesol, 별하=Byeolha, 이든=Iden, 마루=Maru, 보람=Boram, 나래=Narae, 도담=Dodam, 아라=Ara, 시아=Sia, 하랑=Harang, 로아=Roa, 단비=Danbi`);
/** 세트 · 레이드 · 제작 · 직업: '○○의 검' 의 앞말 */
const OWNER = list(`
새벽 기사단=Dawn Knights, 붉은 사자=Red Lion, 강철 맹세=Steel Vow, 광전사의 피=Berserker's Blood, 백은 성기사=Silver Paladin, 검성의 유산=Sword Saint's Legacy, 폭풍 방패=Storm Shield, 용 사냥꾼=Dragon Hunter, 황혼 근위대=Twilight Guard, 대지의 거인=Earth Giant
숲의 수호자=Forest Guardian, 바람 사냥꾼=Wind Hunter, 매의 눈=Hawk Eye, 달빛 순찰대=Moonlight Patrol, 정령의 노래=Spirit Song, 독사의 길=Viper's Path, 별빛 궁수=Starlight Archer, 서리 늑대=Frost Wolf, 황야의 추적자=Wildland Tracker, 새벽 깃털=Dawn Feather
무법자의 총잡이=Outlaw Gunman, 황동 기계공=Brass Machinist, 포병대의 긍지=Artillery Pride, 화약 연금술사=Powder Alchemist, 강철 폭풍=Steel Storm, 사막 보안관=Desert Sheriff, 별똥별 포수=Shooting Star Gunner, 붉은 불꽃=Red Flame, 천둥 포대=Thunder Battery, 증기 기사=Steam Knight
대현자의 지혜=Great Sage's Wisdom, 불사조의 불꽃=Phoenix Flame, 서리 여왕=Frost Queen, 폭풍 군주=Storm Lord, 망자의 군주=Lord of the Dead, 별의 운명=Star's Fate, 용암의 심장=Heart of Lava, 시간 술사=Chronomancer, 달의 마녀=Moon Witch, 수정 탑=Crystal Tower
끈적이=Sticky, 독버섯=Toadstool, 화염군주=Flame Lord, 서리여왕=Frost Queen, 강철기사=Steel Knight, 뇌전거인=Storm Giant, 심연=Abyss, 황금황제=Golden Emperor, 그림자마왕=Shadow Lord, 태초=Primordial
견습공=Apprentice, 숙련공=Journeyman, 장인=Artisan, 명장=Expert, 거장=Master`);
const PLACE = list(`
잿빛 고원=the Ashen Plateau, 가라앉은 왕국=the Sunken Kingdom, 서리 협곡=the Frost Canyon, 불타는 사막=the Burning Desert, 고요한 늪=the Silent Swamp, 별이 떨어진 언덕=Fallen Star Hill, 무너진 성채=the Ruined Citadel, 안개 항구=Mist Harbor, 거미 숲=Spider Forest, 용의 무덤=the Dragon's Grave
바람의 탑=the Tower of Wind, 달빛 호수=Moonlight Lake, 구리 광산=the Copper Mine, 잊힌 신전=the Forgotten Temple, 해적 만=Pirate Bay, 황금 시장=the Golden Market, 얼음 동굴=the Ice Cave, 붉은 협곡=the Red Canyon, 은빛 강=Silver River, 흑요석 산맥=the Obsidian Mountains
유령 마을=Ghost Village, 첫눈 마을=First Snow Village, 천둥 평원=Thunder Plains, 새벽 언덕=Dawn Hill, 버섯 골짜기=Mushroom Valley, 소금 평원=the Salt Plains, 구름 정원=the Cloud Garden, 등대 섬=Lighthouse Island, 종이 도서관=the Paper Library, 시계탑 도시=Clocktower City
여우 고개=Fox Pass, 꽃잎 계곡=Petal Valley, 유리 사막=the Glass Desert, 고래 무덤=the Whale's Grave, 벼락 숲=Thunderbolt Forest, 왕의 길=the King's Road, 동굴 시장=the Cave Market, 별빛 대장간=the Starlight Forge, 눈보라 요새=Blizzard Fortress, 마지막 여관=the Last Inn`);
/** 유니크 설명 (item-db.js FLAVORS 와 같은 차례, 자리 이름은 PLACES 차례) */
const FLAVOR = `The last masterpiece left by a smith of {p}.
It was still warm when found in {p}.
After many owners, it slept in {p}.
The people of {p} do not speak this name lightly.
At night it glows faintly toward {p}.
Legends of {p} say it has never lost.
A merchant from {p} refused to sell only this.
Each grip brings the scent of wind from {p}.
Left behind by one who guarded {p}.
Said to be made from a star that fell on {p}.
Children of {p} fall asleep to its story.
It holds a promise made long ago in {p}.
The last gift from the king of {p} to a retainer.
Someone beyond {p} is still looking for it.
Even in the storms of {p}, it never lost its light.
Its maker left for {p}.
Only its name remains in the records of {p}.
It endured a hundred winters in {p}.
It appears in the songs of {p}.
The last thing the guardian of {p} held before sleep.
In {p}, the day it is seen becomes a festival.
Its name is written in a corner of the map of {p}.
Elders of {p} say it chooses its own master.
The one who returned from {p} carried only this.
It has never been won at the auctions of {p}.
Said to be made on the first morning of {p}.
It once hung above the gates of {p}.
A constellation over {p} looks just like it.
The poem a poet of {p} wrote for it is still unfinished.
Whoever lost it in {p} still cannot smile.`.split('\n');
/** 유니크 옵션 묶음 */
const THEME = list('광전=Berserk, 수호=Guard, 마도=Arcane, 거인 사냥=Giant Hunting, 질풍=Gale, 화염=Fire, 뇌전=Storm, 생명=Life, 성스러움=Holy, 학자=Scholar');

/** 띄어쓰기로 나눈 말을 앞에서부터 가장 긴 것끼리 맞춘다. 하나라도 모르면 null */
function split(words, ...tables) {
  const out = [];
  for (let i = 0; i < words.length;) {
    let n = Math.min(4, words.length - i);
    let hit = null;
    for (; n > 0 && !hit; n--) {
      const w = words.slice(i, i + n).join(' ');
      for (let t = 0; t < tables.length && !hit; t++) if (Object.hasOwn(tables[t], w)) hit = { t, en: tables[t][w], n };
    }
    if (!hit) return null;
    out.push(hit);
    i += hit.n;
  }
  return out;
}
const join = (a) => a.map((x) => x.en).join(' ');
/** '○○의' 앞말: 이미 영어로 나온 직업 · 세트 이름도 받는다 */
function owner(s) {
  if (Object.hasOwn(OWNER, s)) return OWNER[s];
  if (typeof __ENOF !== 'undefined' && __ENOF[s]) return __ENOF[s]; // eslint-disable-line no-undef
  return !/[가-힣]/.test(s) ? s : null;
}

/** 장비 이름 하나 (모르는 이름이면 null) */
export function itemNameEn(name) {
  const s = name.trim();
  for (const t of [BASE, OWNER, THEME, PREFIX, SUFFIX]) if (Object.hasOwn(t, s)) return t[s];
  // 끝말이 바탕 장비: [접미] [접두] [재질] 바탕
  const words = s.split(' ');
  for (let k = 0; k < words.length; k++) {
    const base = words.slice(k).join(' ');
    if (!Object.hasOwn(BASE, base)) continue;
    const head = words.slice(0, k);
    const own = /^(.*)의$/.exec(head.join(' '));
    // 제작 장비: [접두] 장인의 단조검 · 세트 · 레이드 · 직업: 새벽 기사단의 검
    if (own) {
      const w = own[1].split(' ');
      for (let i = 0; i < w.length; i++) {
        const o = owner(w.slice(i).join(' '));
        const pre = o && split(w.slice(0, i), PREFIX);
        if (pre) return [join(pre), o, BASE[base]].filter(Boolean).join(' ');
      }
    }
    // 제작 목록: 장인 단조검
    if (Object.hasOwn(OWNER, head.join(' '))) return `${OWNER[head.join(' ')]} ${BASE[base]}`;
    const parts = split(head, SUFFIX, PREFIX, MATERIAL);
    if (parts) return [join(parts.filter((x) => x.t > 0)), BASE[base], join(parts.filter((x) => x.t === 0))].filter(Boolean).join(' ');
  }
  // 유니크 · 영웅: 잿빛 송곳니 · 벨노르의 송곳니
  for (let k = 1; k < words.length; k++) {
    const noun = words.slice(k).join(' ');
    const head = words.slice(0, k).join(' ');
    if (!Object.hasOwn(NOUN, noun)) continue;
    if (Object.hasOwn(EPITHET, head)) return `${EPITHET[head]} ${NOUN[noun]}`;
    const h = head.endsWith('의') ? head.slice(0, -1) : '';
    if (Object.hasOwn(HERO, h)) return `${HERO[h]}'s ${NOUN[noun]}`;
  }
  return null;
}

let flavors = null;
function flavorEn(s) {
  if (!flavors) {
    const P = Object.values(PLACE);
    flavors = new Map(UNIQUES.map((u, i) => [u.flavor, FLAVOR[Math.floor((i * 7) / P.length) % FLAVOR.length].replace('{p}', P[(i * 7) % P.length])]));
  }
  return flavors.get(s) || null;
}

/** 화면에 나타나는 글 · 설명(title 등)을 지켜보다가 한국어 이름이 있으면 영어로. 입력 칸은 건드리지 않는다 */
export function watchNames(root) {
  const HAN = /[가-힣]/;
  const node = (n) => {
    if (n.nodeType === 3) { if (HAN.test(n.data)) { const s = textEn(n.data); if (s !== n.data) n.data = s; } return; }
    if (n.nodeType !== 1 || n.tagName === 'TEXTAREA' || n.tagName === 'SCRIPT') return;
    for (const a of ['title', 'placeholder', 'aria-label']) { const v = n.getAttribute(a); if (v && HAN.test(v)) { const s = textEn(v); if (s !== v) n.setAttribute(a, s); } }
    for (let c = n.firstChild; c; c = c.nextSibling) node(c);
  };
  node(root);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') node(m.target);
      else for (const n of m.addedNodes) node(n);
    }
  }).observe(root, { childList: true, subtree: true, characterData: true });
}

const memo = new Map();
/** 글 속에 남은 한국어 장비 이름을 영어로 (모르는 말은 그대로) */
export function textEn(text) {
  if (!/[가-힣]/.test(text)) return text;
  if (memo.has(text)) return memo.get(text);
  const q = /^(\s*[“"]?)(.*?)([”"]?\s*)$/s.exec(text);
  const f = flavorEn(q[2]);
  const out = f ? q[1] + f + q[3] : text.replace(/(?:[A-Za-z][A-Za-z' ]*의 )?[가-힣]+(?: [가-힣]+)*/g, (m) => {
    const one = itemNameEn(m);
    if (one) return one;
    // 앞뒤에 다른 말이 붙어 있으면 이름인 토막만
    const w = m.split(' ');
    for (let n = w.length - 1; n > 1; n--) for (let i = 0; i + n <= w.length; i++) {
      const en = itemNameEn(w.slice(i, i + n).join(' '));
      if (en) return [...w.slice(0, i), en, ...w.slice(i + n)].join(' ');
    }
    return m;
  });
  if (memo.size > 3000) memo.clear();
  memo.set(text, out);
  return out;
}

/** 경매장 이름 검색: 영어로 친 말 → 저장된 한국어 이름의 말 (없으면 그대로) */
export function searchKo(q) {
  const s = q.trim().toLowerCase();
  if (!s || /[가-힣]/.test(s)) return q;
  for (const t of [BASE, OWNER, NOUN, MATERIAL, PREFIX, EPITHET, HERO]) for (const [ko, en] of Object.entries(t)) if (en.toLowerCase() === s) return ko;
  for (const t of [BASE, OWNER, NOUN]) for (const [ko, en] of Object.entries(t)) if (en.toLowerCase().includes(s)) return ko;
  return q;
}
