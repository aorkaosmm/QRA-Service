package com.calendarpg.app;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Random;

/**
 * 필드 스킬(자동 시전 84종) · 기본 공격 투사체. Windows 작업표시줄 필드(desktop/src/renderer/battle/skillfx.js)와 같은 규칙 · 같은 그림.
 * 직업마다 메커니즘(mech)이 하나씩, 84개가 모두 다르게 움직인다. 시전하면 메커니즘이 조각(Ent)들을 만든다:
 *   mv(용사 움직임: 돌진 · 도약 · 순간이동) · proj(투사체) · zone(장판 · 벽) · pet(소환수) · beam(광선) · wave(파동) · strike(내리꽂기 · 표식) · boom(폭발 그림)
 * 좌표는 필드 도트 단위: x = 오른쪽, y = 땅(0)에서 위로. 그리기는 Painter:
 *   px(x, y, w, h, color, a) · glow(x, y, r, color, a)(더해지는 빛) · line · ring(cx, cy, rx, ry, color, a, from, to) · disc
 *   sprite(name, frame, x, y, flip, a) — 스킬 그림(skill-art.js → sprites.json "skillArt"), 발밑 가운데가 (x, y)
 *   hero(x, y, flip, color, a, pose) — 시전한 쪽 모습을 한 색으로 (잔상 · 분신). color 가 ORIGINAL(0)이면 본래 색
 * 세계(World)에게 묻고 알린다:
 *   foes(x, r) → 가까운 순 [Foe] · foe(id) → Foe (죽었으면 null)
 *   hit(x0, x1, m, fx, E) · hitOne(id, m, fx, E) — 공격력 × m 피해 + 효과 E (St 목록)
 *   pull(x0, x1, cx, speed, dt) 끌어당기기(음수면 밀어내기) · move(x0, x1, dx) 함께 밀고 가기 · wall(x0, x1) 막는 벽(이번 프레임)
 *   taunt(x) 미끼 · heal(비율) · buff(종류, 초) · shake(세기) · bounds() → [왼쪽, 오른쪽] · burst(x, y, color, n)
 * 용사 움직임은 fx.mv = { x, y, pose, a, face, hold } 로 알리고 필드가 시전한 쪽(용사 · 파티원)을 그 자리에 놓는다 (없으면 null).
 */
final class SkillFx {
    private SkillFx() { }

    static final float TAU = (float) (Math.PI * 2);
    static final float PI = (float) Math.PI;
    /** 대상 없음 (id) */
    static final int NO = Integer.MIN_VALUE;
    /** hero() 색: 본래 색 그대로 */
    static final int ORIGINAL = 0;
    static final int WHITE = 0xffffffff;
    private static final Random RND = new Random();

    static float R(float a, float b) { return a + RND.nextFloat() * (b - a); }

    static float rnd() { return RND.nextFloat(); }

    static float clamp(float v, float a, float b) { return Math.max(a, Math.min(b, v)); }

    static float lerp(float a, float b, float u) { return a + (b - a) * u; }

    static float easeOut(float u) { return 1 - (1 - u) * (1 - u); }

    static float easeIn(float u) { return u * u; }

    static float fade(float u) { return clamp(1 - u, 0, 1); }

    static int sign(float v) { return v > 0 ? 1 : v < 0 ? -1 : 0; }

    /** sgn(v) || def (JS 의 0 은 거짓) */
    static int sgnOr(float v, int def) { int s = sign(v); return s != 0 ? s : def; }

    static float hump(float u) { return 4 * u * (1 - u); }

    static float hypot(float x, float y) { return (float) Math.sqrt(x * x + y * y); }

    static float sin(double a) { return (float) Math.sin(a); }

    static float cos(double a) { return (float) Math.cos(a); }

    static int floor(float v) { return (int) Math.floor(v); }

    /** '#rrggbb' → ARGB (불투명) */
    static int hex(String s, int def) {
        if (s == null) return def;
        String h = s.trim();
        if (h.startsWith("#")) h = h.substring(1);
        if (h.length() != 6) return def;
        try { return 0xff000000 | Integer.parseInt(h, 16); } catch (NumberFormatException e) { return def; }
    }

    /* ── 효과 ─────────────────────────────── */

    /**
     * 효과 하나. k = slow(v 비율) · stun · root(look) · freeze(끝날 때 m 피해) · burn(m, v = 번지는 횟수) · bleed(m) · poison(m, 겹침) · fear
     * · vuln(v 받는 피해 증가) · frog · lift(끝날 때 m 피해) · link(v 나눠 받기) · mark(죽으면 m 폭발) · push(v, x = 밀어내는 중심) · up(v) · crit · exec(v 체력 비율)
     */
    static final class St {
        final String k, look;
        final float t, v, m, x;

        St(String k, float t, float v, float m, String look, float x) {
            this.k = k; this.t = t; this.v = v; this.m = m; this.look = look == null ? "" : look; this.x = x;
        }
    }

    static St st(String k, float t) { return new St(k, t, 0, 0, "", Float.NaN); }

    static St st(String k, float t, float v) { return new St(k, t, v, 0, "", Float.NaN); }

    static St st(String k, float t, float v, float m) { return new St(k, t, v, m, "", Float.NaN); }

    static St st(String k, float t, float v, float m, String look) { return new St(k, t, v, m, look, Float.NaN); }

    static St PUSH(float v, float x) { return new St("push", 0, v, 0, "", x); }

    static St UP(float v) { return new St("up", 0, v, 0, "", Float.NaN); }

    static final List<St> NONE = Collections.emptyList();

    static List<St> E(St... s) { return Arrays.asList(s); }

    /* ── 그리기 · 세계 ─────────────────────────────── */

    /** 그리기 도구 (Android Canvas · 테스트용 기록기) */
    abstract static class Painter {
        /** 필드 높이 (도트) */
        abstract int H();

        abstract void px(float x, float y, float w, float h, int color, float a);

        /** 광원: 더하기 합성으로 밝게 */
        abstract void glow(float x, float y, float r, int color, float a);

        void line(float x0, float y0, float x1, float y1, int color, float a) {
            int n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
            for (int i = 0; i <= n; i++) px(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, 1, 1, color, a);
        }

        void ring(float cx, float cy, float rx, float ry, int color, float a, float from, float to) {
            if (rx <= 0 || ry <= 0 || a <= 0.01f) return;
            int n = Math.max(8, Math.round((rx + ry) * Math.abs(to - from) * 0.6f));
            for (int i = 0; i <= n; i++) {
                double t = from + (to - from) * (double) i / n;
                px(cx + (float) Math.cos(t) * rx, cy + (float) Math.sin(t) * ry, 1, 1, color, a);
            }
        }

        void ring(float cx, float cy, float rx, float ry, int color, float a) {
            ring(cx, cy, rx, ry, color, a, 0, TAU);
        }

        void disc(float cx, float cy, float r, int color, float a) {
            if (r <= 0 || a <= 0.01f) return;
            int rr = (int) Math.ceil(r);
            for (int yy = -rr; yy <= rr; yy++) {
                float w = (float) Math.sqrt(Math.max(0, r * r - yy * yy));
                if (w > 0.2f) px(cx - w, cy + yy, Math.max(1, w * 2), 1, color, a);
            }
        }

        /** 스킬 그림 (skill-art.js): (x, y) = 그림 아래 가운데(발밑) */
        void sprite(String name, String frame, float x, float y, boolean flip, float a) { }

        /** 크기를 sc 배로 바꿔 그리는 스킬 그림 (전설 무기 고유 스킬의 나무 · 탈것) */
        void spriteS(String name, String frame, float x, float y, boolean flip, float a, float sc) { }

        /** 거대한 무기: 장비 그림을 size 도트 크기로, 가리키는 각도 ang(도, 앞 = 0 · 위 = 90)로 */
        void weapon(LegendFx.Seq q, float x, float y, float size, float ang, boolean flip, float a) { }

        /** 시전한 쪽(용사 · 파티원) 모습을 한 색으로 (color == ORIGINAL 이면 본래 색) */
        void hero(float x, float y, boolean flip, int color, float a, String pose) { }
    }

    /** 세계가 알려 주는 적 하나 (hp = 남은 비율) */
    static final class Foe {
        int id;
        float x, y, s = 1, hp = 1, maxHp = 1;

        Foe() { }

        Foe(int id, float x, float y, float s, float hp, float maxHp) {
            this.id = id; this.x = x; this.y = y; this.s = s; this.hp = hp; this.maxHp = maxHp;
        }
    }

    /** 스킬이 다루는 세계 (필드는 몬스터, 보스전은 보스 하나) */
    interface World {
        /** x 에서 r 안의 적, 가까운 순 */
        List<Foe> foes(float x, float r);

        /** id 의 적 (죽었으면 null) */
        Foe foe(int id);

        void hit(float x0, float x1, float m, Fx fx, List<St> E);

        void hitOne(int id, float m, Fx fx, List<St> E);

        void pull(float x0, float x1, float cx, float speed, float dt);

        void move(float x0, float x1, float dx);

        void wall(float x0, float x1);

        void taunt(float x);

        void heal(float frac);

        void buff(String kind, float dur);

        void shake(float n);

        float[] bounds();

        void burst(float x, float y, int color, int n);
    }

    /* ── 자료 ─────────────────────────────── */

    /** 기본 공격 (skills.js 의 ATTACKS · heroStats().attack) */
    static final class Attack {
        String kind = "melee", proj = "";
        float range = 14, cd = 0.75f, mult = 1, speed = 0;
        boolean knock = true;

        boolean melee() { return "melee".equals(kind); }

        static Attack parse(JSONObject o) {
            Attack a = new Attack();
            if (o == null) return a;
            a.kind = o.optString("kind", a.kind);
            a.proj = o.optString("proj", "");
            if ("null".equals(a.proj)) a.proj = "";
            a.range = (float) o.optDouble("range", a.range);
            a.cd = (float) Math.max(0.15, o.optDouble("cd", a.cd));
            a.mult = (float) o.optDouble("mult", a.mult);
            a.speed = (float) o.optDouble("speed", a.speed);
            a.knock = o.optBoolean("knock", a.melee());
            return a;
        }

        static Attack sword() { return new Attack(); }
    }

    /** 자동 시전 스킬 하나 (skills.js 의 autoSkillOf · 패시브 · 장비 옵션 반영, field-sync.js 의 autoForField) */
    static final class Auto {
        String job = "", name = "", mech = "dash";
        int color = WHITE, color2 = WHITE;
        float cd = 7, mult = 1, reach = 40;
        /** 전설 무기 고유 스킬이면 동작표 (아니면 null) */
        LegendFx.Seq legend;

        static Auto parse(JSONObject o) {
            Auto a = new Auto();
            if (o == null) return a;
            a.job = o.optString("job", "");
            a.name = o.optString("name", "");
            a.mech = o.optString("mech", "dash");
            a.color = hex(o.optString("color", null), WHITE);
            a.color2 = hex(o.optString("color2", null), WHITE);
            a.cd = (float) Math.max(1, o.optDouble("cd", 7));
            a.mult = (float) o.optDouble("mult", 1);
            a.reach = (float) o.optDouble("reach", 40);
            if (!(a.reach > 0)) a.reach = 40;
            if ("legend".equals(a.mech)) a.legend = LegendFx.Seq.parse(o);
            return a;
        }
    }

    /** 용사 움직임 (이번 프레임) */
    static final class Mv {
        float x, y, a = 1;
        String pose = "idle0";
        int face = 1;
        boolean hold;
    }

    /** 파편 하나 */
    static final class Bit {
        float x, y, vx, vy, life, t, s, g, a;
        int c;
    }

    /** 시전 하나 */
    static final class Fx {
        String mech = "dash", name = "";
        int c = WHITE, c2 = WHITE, dir = 1;
        float mult = 1, x, ox, tx, hand = 11, reach = 40, t, dur = 0.2f;
        float[] near = new float[0];
        boolean boss, started;
        /** 그리다 잘못된 시전 (필드가 다음 프레임에 지운다) */
        boolean broken;
        final ArrayList<Ent> ents = new ArrayList<>();
        final ArrayList<Bit> bits = new ArrayList<>();
        Mv mv;
        LegendFx.Seq lg;
        /** 필드가 쓰는 칸: 시전한 쪽 (용사 · 파티원) */
        Object owner;
        /** 필드가 쓰는 칸: 보스전 숫자 (보여 줄 때까지) */
        String bossText;
        float bossNumX, bossNumY, bossNumScale = 1, bossNumDelay;
        int bossNumColor = WHITE;
        boolean bossNumShown = true;
    }

    /* ───────────── 시전 · 진행 ───────────── */

    /**
     * 자동 시전 스킬 하나를 만든다 (조각은 처음 진행할 때 세계를 보고 만든다).
     * x = 시전한 쪽 x, tx = 목표 x, near = 가까운 적 x 목록, hand = 손 높이
     */
    static Fx castFx(Auto a, float x, int dir, float tx, float[] near, float hand, boolean boss) {
        Fx fx = new Fx();
        fx.dir = dir == 0 ? 1 : dir;
        fx.near = near != null && near.length > 0 ? near.clone() : new float[] { Float.isNaN(tx) ? x + fx.dir * 30 : tx };
        fx.lg = a.legend;
        fx.mech = a.legend != null ? "legend" : hasMech(a.mech) ? a.mech : "dash";
        fx.name = a.name == null ? "" : a.name;
        fx.c = a.color;
        fx.c2 = a.color2;
        fx.mult = a.mult != 0 ? a.mult : 1;
        fx.x = x;
        fx.ox = x;
        fx.tx = Float.isNaN(tx) ? fx.near[0] : tx;
        fx.hand = Float.isNaN(hand) ? 11 : hand;
        fx.reach = a.reach > 0 ? a.reach : 40;
        fx.boss = boss;
        return fx;
    }

    /** 한 프레임 진행. followX = 시전한 쪽의 지금 x (NaN 이면 그대로). 끝나면 false */
    static boolean stepFx(Fx fx, float dt, World w, float followX) {
        if (!Float.isNaN(followX) && !Float.isInfinite(followX)) fx.ox = followX;
        if (!fx.started) {
            fx.started = true;
            cast(fx, w);
        }
        fx.t += dt;
        fx.mv = null;
        // 진행 중에 새 조각이 생길 수 있다: 이번 프레임에 있던 것만 (새 것도 t0 가 되면 같은 프레임에 움직인다)
        for (int i = 0; i < fx.ents.size(); i++) {
            Ent e = fx.ents.get(i);
            if (e.done || fx.t < e.t0) continue;
            e.age = fx.t - e.t0;
            if (!step(e, fx, dt, w)) e.done = true;
        }
        for (int i = fx.ents.size() - 1; i >= 0; i--) if (fx.ents.get(i).done) fx.ents.remove(i);
        stepBits(fx, dt);
        return !fx.ents.isEmpty() || !fx.bits.isEmpty() || fx.t < fx.dur;
    }

    static void drawFx(Fx fx, Painter g) {
        for (int i = 0; i < fx.ents.size(); i++) {
            Ent e = fx.ents.get(i);
            if (fx.t >= e.t0 && !e.done) draw(e, fx, g);
        }
        for (int i = 0; i < fx.bits.size(); i++) {
            Bit b = fx.bits.get(i);
            g.px(b.x, b.y, b.s, b.s, b.c, fade(b.t / b.life) * b.a);
        }
    }

    private static boolean step(Ent e, Fx fx, float dt, World w) {
        switch (e.k) {
            case "mv": return stepMv(e, fx, dt, w);
            case "proj": return stepProj(e, fx, dt, w);
            case "zone": return stepZone(e, fx, dt, w);
            case "pet": return stepPet(e, fx, dt, w);
            case "beam": return stepBeam(e, fx, dt, w);
            case "wave": return stepWave(e, fx, dt, w);
            case "strike": return stepStrike(e, fx, dt, w);
            case "boom": return e.age < e.life;
            case "lg": return LegendFx.step(e.lg, e.age, fx, w);
            default: return false;
        }
    }

    private static void draw(Ent e, Fx fx, Painter g) {
        switch (e.k) {
            case "mv": drawMv(e, fx, g); break;
            case "proj": drawProj(e, fx, g); break;
            case "zone": drawZone(e, fx, g); break;
            case "pet": drawPet(e, fx, g); break;
            case "beam": drawBeam(e, fx, g); break;
            case "wave": drawWave(e, fx, g); break;
            case "strike": drawStrike(e, fx, g); break;
            case "boom": drawBoom(e, fx, g); break;
            case "lg": LegendFx.draw(e.lg, e.age, fx, g); break;
            default: break;
        }
    }

    /* ───────────── 도우미 ───────────── */

    static Ent ent(Fx fx, String k, String mode, float t0) {
        Ent e = new Ent();
        e.k = k;
        e.mode = mode;
        e.t0 = fx.t + t0;
        fx.ents.add(e);
        return e;
    }

    /** 가까운 적 (시전한 쪽에서) */
    static List<Foe> targets(Fx fx, World w) { return targets(fx, w, fx.reach); }

    static List<Foe> targets(Fx fx, World w, float r) {
        List<Foe> l = w.foes(fx.ox, r);
        return l != null ? l : Collections.<Foe>emptyList();
    }

    static Foe firstFoe(Fx fx, World w) { List<Foe> l = targets(fx, w); return l.isEmpty() ? null : l.get(0); }

    static Foe farFoe(Fx fx, World w) { List<Foe> l = targets(fx, w); return l.isEmpty() ? null : l.get(l.size() - 1); }

    static float aimX(Fx fx, Foe f) { return f != null ? f.x : fx.tx; }

    static float bodyY(Foe f) { return f.y + 5 * f.s; }

    /** 시전한 쪽에서 앞으로 lo~hi 사이로 맞춘 x */
    static float along(Fx fx, float x, float lo, float hi) { return fx.x + fx.dir * clamp((x - fx.x) * fx.dir, lo, hi); }

    static float inside(World w, float x) { return inside(w, x, 6); }

    static float inside(World w, float x, float pad) { float[] b = w.bounds(); return clamp(x, b[0] + pad, b[1] - pad); }

    /** 점 (x, y) 반지름 r 안에 몸이 닿는 적 */
    static List<Foe> touching(World w, float x, float y, float r, boolean useY) {
        ArrayList<Foe> out = new ArrayList<>();
        List<Foe> l = w.foes(x, r + 18);
        if (l == null) return out;
        for (Foe f : l) {
            if (Math.abs(f.x - x) > r + 2 + f.s * 3) continue;
            if (useY && Math.abs(bodyY(f) - y) > r + 3 + 5 * f.s) continue;
            out.add(f);
        }
        return out;
    }

    static void bit(Fx fx, float x, float y, float vx, float vy, float life, int c) { bit(fx, x, y, vx, vy, life, c, 1, 0, 1); }

    static void bit(Fx fx, float x, float y, float vx, float vy, float life, int c, float s, float g) { bit(fx, x, y, vx, vy, life, c, s, g, 1); }

    static void bit(Fx fx, float x, float y, float vx, float vy, float life, int c, float s, float g, float a) {
        if (fx.bits.size() >= 220) return;
        Bit b = new Bit();
        b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.life = life; b.t = 0; b.c = c; b.s = s; b.g = g; b.a = a;
        fx.bits.add(b);
    }

    static void spray(Fx fx, float x, float y, int n, int c) { spray(fx, x, y, n, c, 40, 50, 0.5f, 160, 1); }

    static void spray(Fx fx, float x, float y, int n, int c, float sp, float up, float life) { spray(fx, x, y, n, c, sp, up, life, 160, 1); }

    static void spray(Fx fx, float x, float y, int n, int c, float sp, float up, float life, float g) { spray(fx, x, y, n, c, sp, up, life, g, 1); }

    static void spray(Fx fx, float x, float y, int n, int c, float sp, float up, float life, float g, float s) {
        for (int i = 0; i < n; i++) bit(fx, x, y, R(-sp, sp), R(up * 0.3f, up), R(life * 0.6f, life), c, s, g);
    }

    static void stepBits(Fx fx, float dt) {
        boolean old = false;
        for (Bit b : fx.bits) {
            b.t += dt;
            b.vy -= b.g * dt;
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            if (b.y < 0) { b.y = 0; b.vy = 0; b.vx *= 0.5f; }
            if (b.t >= b.life) old = true;
        }
        if (old) for (int i = fx.bits.size() - 1; i >= 0; i--) if (fx.bits.get(i).t >= fx.bits.get(i).life) fx.bits.remove(i);
    }

    /** 폭발 그림 (피해는 부른 쪽이 준다) */
    static Ent boom(Fx fx, String look, float x, float y, float r) { return boom(fx, look, x, y, r, 0.45f, fx.c, fx.c2); }

    static Ent boom(Fx fx, String look, float x, float y, float r, float life) { return boom(fx, look, x, y, r, life, fx.c, fx.c2); }

    static Ent boom(Fx fx, String look, float x, float y, float r, float life, int c, int c2) {
        Ent e = ent(fx, "boom", look, 0);
        e.x = x; e.y = y; e.r = r; e.life = life; e.c = c; e.c2 = c2;
        return e;
    }

    /** 터뜨리기: 범위 피해 + 폭발 그림 + 파편 */
    static void blast(Fx fx, World w, float x, float r, float m, List<St> E, String look, float shake) {
        if (m > 0) w.hit(x - r, x + r, m, fx, E);
        boom(fx, look, x, 3, r);
        spray(fx, x, 2, 6, "frost".equals(look) ? WHITE : fx.c2, r * 3, 60, 0.45f);
        if (shake > 0) w.shake(shake);
    }

    static void setMv(Fx fx, float x, float y, String pose) { setMv(fx, x, y, pose, 1, fx.dir); }

    static void setMv(Fx fx, float x, float y, String pose, float a) { setMv(fx, x, y, pose, a, fx.dir); }

    static void setMv(Fx fx, float x, float y, String pose, float a, int face) {
        Mv m = new Mv();
        m.x = x; m.y = y; m.pose = pose; m.a = a; m.face = face;
        fx.mv = m;
    }

    static Ent mv(Fx fx, String mode, float t0) {
        Ent e = ent(fx, "mv", mode, t0);
        e.x0 = fx.x;
        e.x1 = fx.x;
        e.y = 0;
        e.trail = new ArrayList<>();
        e.m = fx.mult;
        e.n = -1;
        return e;
    }

    static Ent hold(Fx fx, String pose, float dur) { return hold(fx, pose, dur, 0); }

    static Ent hold(Fx fx, String pose, float dur, float t0) {
        Ent e = mv(fx, "pose", t0);
        e.pose = pose;
        e.dur = dur;
        return e;
    }

    static void trailAdd(Ent e, Fx fx, float x, float y) {
        float[] last = e.trail.isEmpty() ? null : e.trail.get(e.trail.size() - 1);
        // 매 프레임 남기면 겹쳐서 빛 덩어리가 된다: 시간 · 거리 간격을 둔다
        if (last == null || fx.t - last[2] >= 0.045f || hypot(x - last[0], y - last[1]) >= 5) e.trail.add(new float[] { x, y, fx.t });
        while (!e.trail.isEmpty() && fx.t - e.trail.get(0)[2] > 0.3f) e.trail.remove(0);
    }

    /** 투사체 하나 (기본값) */
    static Ent shot(Fx fx, String mode, float t0) {
        Ent e = ent(fx, "proj", mode, t0);
        e.x = fx.x + fx.dir * 6;
        e.y = fx.hand;
        e.vx = 0;
        e.vy = 0;
        e.life = 2;
        e.hm = "none";
        e.r = 4;
        e.m = 0;
        e.E = NONE;
        e.on = "";
        e.look = "arrow";
        e.hits = new HashSet<>();
        e.useY = true;
        return e;
    }

    /** (x, y)에서 적 f 의 몸으로 sp 속도로 가는 투사체 속도 {vx, vy, t} */
    static float[] aimAt(float x, float y, Foe f, float sp, float fallbackX, int dir) {
        float tx = f != null ? f.x : fallbackX;
        float ty = f != null ? bodyY(f) : y;
        float dx = tx - x;
        if (dx == 0) dx = dir;
        float dy = ty - y;
        float d = hypot(dx, dy);
        if (d == 0) d = 1;
        return new float[] { (dx / d) * sp, (dy / d) * sp, d / sp };
    }

    static List<Foe> first(List<Foe> l, int n) { return l.size() > n ? new ArrayList<>(l.subList(0, n)) : l; }

    static HashMap<Integer, Float> coolMap() { return new HashMap<>(); }

    /* ── 조각 (한 시전 안의 움직이는 것 하나) ── */

    /** 프리즘 갈래 하나 */
    static final class Seg {
        float x0, y0, x1, y1, t;
        int id = NO, c = WHITE;
    }

    /**
     * 조각 하나. 종류(k) = mv · proj · zone · pet · beam · wave · strike · boom, mode = 그 안의 모양.
     * 칸은 skillfx.js 의 조각과 같은 이름 (hit 모드 문자열 = hm, 한 번만 쓰는 hit 깃발 = hit, 0 = 아직)
     */
    static final class Ent {
        /** 전설 무기 고유 스킬 진행 상태 */
        LegendFx.Run lg;
        String k = "", mode = "", pose = "idle0", look = "", on = "", hm = "none";
        float t0, age, life = 1;
        boolean done;
        float x, y, x0, x1, y0, y1, vx, vy, m, r, dur, h, cur, flash, at, sx, sy, tick, acc, act;
        float T, L, ang, rx, ry, cy, spin, sp, dist, rot, turn, delay, tx, ty, py, g, rest, armT, shut, zap;
        float len, grow, mt, mi, mb, ex, off, laser, lx, zapT, punch, fire, slash, jump, wob, cd, drop, hit, erupt;
        float s, bite, shotT, landT, slam, tgtX, tgtY, ramp, split;
        float cx = Float.NaN, px = Float.NaN, fuse = Float.NaN, fbx = Float.NaN, front = Float.NaN, trig = -1;
        int n, face = 1, id = NO, drops, ki, c, c2, backId = NO, tgtId = NO;
        boolean first, burst, landed, blown, fired, gone, home, single, rise, done2, useY, diving, struck, walk, tgtOn;
        int[] ids = new int[0];
        float[] times = new float[0], dives = new float[0], cuts;
        List<float[]> trail = new ArrayList<>(), lines = new ArrayList<>(), pts = new ArrayList<>(), arcs = new ArrayList<>();
        List<float[]> list = new ArrayList<>();
        List<Seg> segs = new ArrayList<>();
        HashSet<Integer> hits = new HashSet<>(), backSet;
        HashMap<Integer, Float> cool = new HashMap<>();
        List<St> E = NONE;
        Ent src;
    }

    /* ───────────── 메커니즘 84종: 시전하면 조각을 만든다 ───────────── */

    static final String[] MECH_IDS = {
        "dash", "rush", "wall", "guards", "dive", "hammer", "spin", "gather", "blinks", "roar", "execute", "wave", "swords", "orbit", "iai", "teleport",
        "pillar", "dome", "chains", "vault", "bell",
        "rain", "flip", "tornado", "wolves", "split", "vines", "pierce", "hawk", "clones", "headshot", "zigzag", "triple", "wildfire", "bloom", "prism",
        "fox", "trap", "net", "cloud", "bounty", "mines",
        "burst", "twirl", "buckshot", "ricochet", "counter", "flare", "bounce", "cluster", "roll", "missiles", "airraid", "turret", "tesla", "mech",
        "drones", "sweep", "flamer", "overheat", "sticky", "rail", "frag",
        "orb", "fireball", "firering", "phoenix", "meteor", "geyser", "nova", "blizzard", "zero", "snowman", "spikes", "chain", "storm", "vortex",
        "sparks", "lift", "skeletons", "drain", "bones", "link", "hex",
    };
    private static final HashSet<String> MECH_SET = new HashSet<>(Arrays.asList(MECH_IDS));

    /** 이 메커니즘을 움직일 수 있나 */
    static boolean hasMech(String mech) { return mech != null && MECH_SET.contains(mech); }

    /** 시전한 쪽이 직접 움직이는 메커니즘 (돌진 · 도약 · 순간이동 · 회전): 둘이 겹치면 뒤의 것을 잠깐 미룬다 */
    private static final HashSet<String> MOVES = new HashSet<>(Arrays.asList("dash", "rush", "dive", "spin", "blinks", "iai", "teleport", "vault", "flip", "twirl", "gather"));

    static boolean movesHero(String mech) { return "legend".equals(mech) || MOVES.contains(mech); }

    private static void cast(Fx fx, World w) {
        if (fx.lg != null) { LegendFx.cast(fx, w); return; }
        final int d = fx.dir;
        switch (fx.mech) {
            // ── 전사 ──
            case "dash": {
                float tx = aimX(fx, firstFoe(fx, w));
                mv(fx, "dash", 0).x1 = fx.boss ? tx - d * 8 : inside(w, along(fx, tx + d * 14, 20, 48));
                break;
            }
            case "rush": {
                float tx = aimX(fx, firstFoe(fx, w));
                mv(fx, "rush", 0).x1 = fx.boss ? tx - d * 10 : inside(w, along(fx, tx + d * 6, 16, 46));
                break;
            }
            case "wall": {
                float wx = along(fx, aimX(fx, firstFoe(fx, w)) - d * 8, 8, 22);
                Ent e = ent(fx, "zone", "wall", 0);
                e.x = wx; e.life = 4.3f; e.tick = 0.5f; e.acc = 0; e.m = fx.mult * 0.1f; e.rise = false;
                hold(fx, "atk2", 0.3f);
                break;
            }
            case "guards":
                for (int i = 0; i < 2; i++) {
                    Ent e = ent(fx, "pet", "guard", i * 0.12f);
                    e.x = fx.x - d * (5 + i * 9); e.y = 0; e.face = d; e.life = 2.7f; e.cd = 0.25f; e.m = fx.mult / 8; e.act = 0;
                }
                break;
            case "dive": {
                float tx = aimX(fx, firstFoe(fx, w));
                mv(fx, "dive", 0).x1 = fx.boss ? tx - d * 6 : inside(w, tx);
                break;
            }
            case "hammer": {
                float L = clamp(Math.abs(aimX(fx, firstFoe(fx, w)) - fx.x) + 16, 30, fx.reach + 6);
                Ent e = shot(fx, "boomer", 0.08f);
                e.x0 = fx.x + d * 6; e.L = L; e.T = 0.45f; e.look = "hammer"; e.hm = "boomer"; e.m = fx.mult * 0.5f; e.backSet = new HashSet<>(); e.life = 1.2f; e.r = 5;
                hold(fx, "atk1", 0.2f);
                break;
            }
            case "spin": {
                float tx = aimX(fx, firstFoe(fx, w));
                Ent e = mv(fx, "spin", 0);
                e.x1 = fx.boss ? tx - d * 10 : inside(w, along(fx, tx + d * 10, 8, 40));
                e.acc = 0;
                break;
            }
            case "gather": {
                Ent h = mv(fx, "hop", 0);
                h.dur = 0.7f; h.h = 22;
                Ent e = ent(fx, "wave", "gather", 0.3f);
                e.x = fx.x; e.life = 1.0f; e.r = 46;
                break;
            }
            case "blinks": {
                List<Foe> list = first(targets(fx, w), 5);
                int[] ids;
                if (list.size() >= 2) { ids = new int[list.size()]; for (int i = 0; i < ids.length; i++) ids[i] = list.get(i).id; }
                else if (list.size() == 1) ids = new int[] { list.get(0).id, list.get(0).id, list.get(0).id };
                else ids = new int[0];
                Ent e = mv(fx, "blink", 0);
                e.ids = ids; e.single = list.size() < 2; e.lines = new ArrayList<>(); e.cur = fx.x; e.face = d;
                break;
            }
            case "roar": {
                hold(fx, "atk0", 0.55f);
                Ent e = ent(fx, "wave", "roar", 0.05f);
                e.x = fx.x; e.life = 0.7f; e.r = 34;
                break;
            }
            case "execute": {
                Foe best = null;
                for (Foe f : targets(fx, w)) if (best == null || f.hp < best.hp) best = f;
                Ent e = ent(fx, "strike", "scythe", 0);
                e.id = best != null ? best.id : -99; e.x = best != null ? best.x : fx.tx; e.y = best != null ? best.y : 0; e.s = best != null ? best.s : 1;
                e.life = 1.0f; e.m = fx.mult;
                break;
            }
            case "wave": {
                hold(fx, "atk1", 0.25f);
                Ent e = shot(fx, "line", 0.05f);
                e.y = fx.hand - 3; e.vx = d * 150; e.life = (fx.reach + 12) / 150; e.look = "crescent"; e.hm = "pierce"; e.r = 5; e.m = fx.mult;
                e.E = E(PUSH(20, fx.x)); e.useY = false;
                break;
            }
            case "swords": {
                List<Foe> list = new ArrayList<>(first(targets(fx, w), 6));
                if (list.isEmpty()) list.add(new Foe(-99, fx.tx, 0, 1, 1, 1));
                for (int i = 0; i < list.size(); i++) {
                    Foe f = list.get(i);
                    Ent e = ent(fx, "strike", "sword", i * 0.07f);
                    e.id = f.id; e.x = f.x; e.drop = 0.95f - i * 0.07f; e.life = 1.5f - i * 0.07f; e.m = fx.mult * 0.6f;
                }
                break;
            }
            case "orbit":
                for (int i = 0; i < 3; i++) {
                    Ent e = shot(fx, "orbit", 0);
                    e.ang = (i * TAU) / 3; e.rx = 15; e.ry = 6; e.cy = 9; e.spin = 7.5f * d; e.life = 4; e.look = "blade"; e.hm = "contact";
                    e.cool = coolMap(); e.cd = 0.35f; e.m = fx.mult * 0.11f; e.r = 4;
                }
                break;
            case "iai": {
                float far = aimX(fx, farFoe(fx, w));
                mv(fx, "iai", 0).x1 = fx.boss ? far - d * 4 : inside(w, along(fx, far + d * 10, 24, 56));
                break;
            }
            case "teleport": {
                Foe f = farFoe(fx, w);
                float sx = fx.boss ? aimX(fx, f) - d * 8 : inside(w, aimX(fx, f));
                float T = clamp(Math.abs(sx - fx.x) / 160, 0.15f, 0.4f);
                Ent s = shot(fx, "arc", 0);
                s.x0 = fx.x + d * 5; s.y0 = fx.hand; s.x1 = sx; s.y1 = 2; s.T = T; s.h = 6; s.look = "magicsword"; s.on = "stuck"; s.life = T + 0.75f;
                Ent e = mv(fx, "tele", 0);
                e.x1 = sx - d * 4; e.sx = sx; e.at = T + 0.12f;
                break;
            }
            case "pillar": {
                Ent e = ent(fx, "strike", "pillar", 0);
                e.x = aimX(fx, firstFoe(fx, w)); e.life = 0.8f; e.m = fx.mult;
                ent(fx, "strike", "heal", 0.3f).life = 0.9f;
                break;
            }
            case "dome": {
                Ent e = ent(fx, "zone", "dome", 0);
                e.life = 3; e.r = 20; e.tick = 0.5f; e.acc = 0.25f; e.m = fx.mult / 6;
                break;
            }
            case "chains": {
                List<Foe> list = first(targets(fx, w), 6);
                for (int i = 0; i < list.size(); i++) {
                    Foe f = list.get(i);
                    Ent e = ent(fx, "strike", "chain", i * 0.05f);
                    e.id = f.id; e.x = f.x; e.y = f.y; e.s = f.s; e.life = 2.3f; e.m = fx.mult * 0.4f;
                }
                hold(fx, "atk0", 0.4f);
                break;
            }
            case "vault": {
                float far = aimX(fx, farFoe(fx, w));
                Ent e = mv(fx, "vault", 0);
                e.x1 = fx.boss ? far - d * 8 : inside(w, along(fx, far + d * 12, 24, 58));
                e.drops = 0;
                break;
            }
            case "bell": {
                Ent e = ent(fx, "wave", "bell", 0);
                e.life = 1.7f; e.n = 0; e.m = fx.mult / 3;
                break;
            }

            // ── 궁수 ──
            case "rain": {
                float tx = aimX(fx, firstFoe(fx, w));
                hold(fx, "atk1", 0.3f);
                for (int i = 0; i < 3; i++) {
                    Ent s = shot(fx, "line", i * 0.05f);
                    s.y = fx.hand + 1; s.vx = d * 30; s.vy = 220; s.life = 0.22f; s.look = "arrow";
                }
                for (int i = 0; i < 8; i++) {
                    Ent e = ent(fx, "strike", "arrow", 0.3f + i * 0.06f);
                    e.x = i == 0 ? tx : tx + R(-16, 16); e.life = 0.55f; e.m = fx.mult * 0.22f;
                }
                break;
            }
            case "flip": {
                Ent e = mv(fx, "flip", 0);
                e.x1 = inside(w, fx.x - d * 18); e.fired = false;
                break;
            }
            case "tornado": {
                hold(fx, "atk1", 0.2f);
                Ent s = shot(fx, "line", 0);
                s.vx = d * 160; s.vy = -50; s.life = 0.1f; s.look = "windarrow";
                Ent e = ent(fx, "zone", "tornado", 0.1f);
                e.x = fx.x + d * 14; e.life = 2.3f; e.tick = 0.3f; e.acc = 0.15f; e.m = fx.mult / 7.5f; e.sp = 26;
                break;
            }
            case "wolves": {
                for (int i = 0; i < 2; i++) {
                    Ent e = ent(fx, "pet", "wolf", i * 0.15f);
                    e.x = fx.x - d * (4 + i * 7); e.y = 0; e.vy = 0; e.face = d; e.life = 4; e.cd = 0.1f + i * 0.25f; e.m = fx.mult * 0.12f; e.jump = 0; e.id = NO;
                }
                Ent b = ent(fx, "boom", "howl", 0);
                b.x = fx.x - d * 6; b.y = 10; b.r = 10; b.life = 0.5f;
                break;
            }
            case "split": {
                Foe f = firstFoe(fx, w);
                float[] v = aimAt(fx.x + d * 6, fx.hand, f, 200, fx.tx, d);
                hold(fx, "atk1", 0.2f);
                Ent s = shot(fx, "line", 0);
                s.vx = v[0]; s.vy = v[1]; s.life = 1; s.look = "goldarrow"; s.hm = "first"; s.m = fx.mult * 0.4f; s.on = "split";
                break;
            }
            case "vines": {
                Ent e = ent(fx, "zone", "vines", 0);
                e.x0 = fx.x + d * 4; e.len = 50; e.grow = 0.6f; e.life = 3.0f; e.tick = 0.6f; e.acc = 0; e.m = fx.mult * 0.5f; e.mt = fx.mult * 0.08f; e.hits = new HashSet<>();
                hold(fx, "atk0", 0.35f);
                break;
            }
            case "pierce": {
                ent(fx, "beam", "sight", 0).life = 0.45f;
                hold(fx, "atk0", 0.45f);
                Ent s = shot(fx, "line", 0.45f);
                s.vx = d * 420; s.life = (fx.reach + 14) / 420; s.look = "snipe"; s.hm = "pierce"; s.ramp = 0.25f; s.m = fx.mult * 0.6f; s.r = 4;
                break;
            }
            case "hawk": {
                Ent e = ent(fx, "pet", "hawk", 0);
                e.x = fx.x - d * 24; e.y = 34; e.face = d; e.life = 2.7f; e.dives = new float[] { 0.45f, 1.15f, 1.85f }; e.ki = 0; e.m = fx.mult / 3;
                e.cx = aimX(fx, firstFoe(fx, w));
                break;
            }
            case "clones":
                for (int i = 0; i < 2; i++) {
                    Ent e = ent(fx, "pet", "clone", 0);
                    e.x = fx.x - d * (12 + 12 * i); e.y = i * 2; e.face = d; e.life = 1.9f;
                    e.times = new float[] { 0.4f + i * 0.12f, 0.8f + i * 0.12f, 1.2f + i * 0.12f }; e.ki = 0; e.m = fx.mult / 6;
                }
                break;
            case "headshot": {
                Foe best = null;
                for (Foe f : targets(fx, w)) if (best == null || f.maxHp > best.maxHp) best = f;
                Ent e = ent(fx, "strike", "reticle", 0);
                e.id = best != null ? best.id : -99; e.x = best != null ? best.x : fx.tx; e.y = best != null ? best.y : 0; e.s = best != null ? best.s : 1;
                e.life = 1.05f; e.m = fx.mult;
                hold(fx, "atk0", 0.85f);
                break;
            }
            case "zigzag": {
                hold(fx, "atk1", 0.2f);
                Ent s = shot(fx, "zig", 0);
                s.vx = d * 140; s.life = (fx.reach + 12) / 140; s.look = "boltarrow"; s.hm = "pierce"; s.r = 4; s.m = fx.mult; s.E = E(st("stun", 0.4f));
                break;
            }
            case "triple": {
                List<Foe> list = targets(fx, w);
                List<List<St>> E3 = Arrays.asList(E(st("burn", 3, 0, 0.06f)), E(st("slow", 3, 0.5f)), E(st("stun", 0.6f)));
                String[] L3 = { "firearrow", "icearrow", "boltarrow" };
                for (int i = 0; i < 3; i++) {
                    Foe f = list.isEmpty() ? null : list.get(i % list.size());
                    float[] v = aimAt(fx.x + d * 6, fx.hand, f, 210, fx.tx, d);
                    Ent s = shot(fx, "line", i * 0.15f);
                    s.vx = v[0]; s.vy = v[1]; s.life = 1; s.look = L3[i]; s.hm = "first"; s.m = fx.mult * 0.35f; s.E = E3.get(i); s.on = L3[i];
                }
                hold(fx, "atk1", 0.45f);
                break;
            }
            case "wildfire": {
                Foe f = firstFoe(fx, w);
                float[] v = aimAt(fx.x + d * 6, fx.hand, f, 190, fx.tx, d);
                hold(fx, "atk1", 0.2f);
                Ent s = shot(fx, "line", 0);
                s.vx = v[0]; s.vy = v[1]; s.life = 1; s.look = "firearrow"; s.hm = "first"; s.m = fx.mult * 0.5f; s.E = E(st("burn", 4, 3, 0.08f)); s.on = "firearrow";
                break;
            }
            case "bloom": {
                hold(fx, "atk1", 0.2f);
                Ent s = shot(fx, "line", 0);
                s.vx = d * 190; s.life = (fx.reach + 12) / 190; s.look = "icearrow"; s.hm = "pierce"; s.r = 4; s.m = fx.mult * 0.3f; s.E = E(st("slow", 2, 0.4f)); s.on = "bloom"; s.useY = false;
                break;
            }
            case "prism": {
                Foe f = firstFoe(fx, w);
                float[] v = aimAt(fx.x + d * 6, fx.hand, f, 320, fx.tx, d);
                hold(fx, "atk1", 0.2f);
                Ent s = shot(fx, "line", 0);
                s.vx = v[0]; s.vy = v[1]; s.life = 1; s.look = "lightarrow"; s.hm = "first"; s.m = fx.mult * 0.5f; s.E = E(st("stun", 0.3f)); s.on = "prism";
                break;
            }
            case "fox": {
                Ent e = ent(fx, "pet", "fox", 0);
                e.x = fx.x; e.y = 12; e.face = d; e.life = 4.5f; e.cd = 0.4f; e.ang = 0; e.m = fx.mult * 0.12f;
                break;
            }
            case "trap": {
                List<Foe> list = targets(fx, w);
                hold(fx, "atk2", 0.25f);
                for (int i = 0; i < 2; i++) {
                    float tx = i < list.size() ? list.get(i).x : aimX(fx, list.isEmpty() ? null : list.get(0)) + d * 10 * i;
                    Ent s = shot(fx, "arc", i * 0.12f);
                    s.x0 = fx.x + d * 4; s.y0 = fx.hand; s.x1 = tx; s.y1 = 0; s.T = 0.32f; s.h = 12; s.look = "trap"; s.on = "trap"; s.life = 6; s.m = fx.mult * 0.55f;
                }
                break;
            }
            case "net": {
                float tx = aimX(fx, firstFoe(fx, w));
                hold(fx, "atk1", 0.25f);
                Ent s = shot(fx, "arc", 0);
                s.x0 = fx.x + d * 5; s.y0 = fx.hand; s.x1 = tx; s.y1 = 3; s.T = 0.35f; s.h = 14; s.look = "netball"; s.on = "net"; s.life = 1; s.m = fx.mult;
                break;
            }
            case "cloud": {
                float tx = aimX(fx, firstFoe(fx, w));
                hold(fx, "atk2", 0.25f);
                Ent s = shot(fx, "arc", 0);
                s.x0 = fx.x + d * 5; s.y0 = fx.hand; s.x1 = tx; s.y1 = 1; s.T = 0.35f; s.h = 14; s.look = "vial"; s.on = "cloud"; s.life = 1; s.m = fx.mult;
                break;
            }
            case "bounty": {
                List<Foe> list = first(targets(fx, w), 3);
                for (int i = 0; i < list.size(); i++) {
                    Foe f = list.get(i);
                    Ent e = ent(fx, "strike", "bounty", i * 0.1f);
                    e.id = f.id; e.x = f.x; e.y = f.y; e.s = f.s; e.life = 0.9f; e.m = fx.mult * 0.4f;
                }
                hold(fx, "atk1", 0.35f);
                break;
            }
            case "mines": {
                float tx = aimX(fx, firstFoe(fx, w));
                hold(fx, "atk2", 0.3f);
                for (int i = 0; i < 5; i++) {
                    Ent s = shot(fx, "arc", i * 0.06f);
                    s.x0 = fx.x + d * 4; s.y0 = fx.hand; s.x1 = tx + (i - 2) * 9; s.y1 = 0; s.T = 0.3f; s.h = 10; s.look = "mine"; s.on = "mine"; s.life = 6; s.m = fx.mult * 0.35f; s.trig = -1;
                }
                break;
            }

            // ── 거너 ──
            case "burst": {
                Foe f = firstFoe(fx, w);
                hold(fx, "atk1", 0.45f);
                for (int i = 0; i < 5; i++) {
                    float[] v = aimAt(fx.x + d * 7, fx.hand + R(-1, 1), f, 300, fx.tx, d);
                    Ent s = shot(fx, "line", i * 0.07f);
                    s.y = fx.hand + R(-1, 1); s.vx = v[0]; s.vy = v[1]; s.life = 0.5f; s.look = "bullet"; s.hm = "first"; s.m = fx.mult * 0.22f; s.on = "muzzle";
                }
                break;
            }
            case "twirl":
                mv(fx, "twirl", 0);
                break;
            case "buckshot": {
                Foe f = firstFoe(fx, w);
                float dxb = aimX(fx, f) - fx.x;
                if (dxb == 0) dxb = d;
                float base = (float) Math.atan2((f != null ? bodyY(f) : fx.hand) - fx.hand, dxb);
                for (int i = 0; i < 7; i++) {
                    float ang = base + (i - 3) * 0.1f;
                    Ent s = shot(fx, "line", 0);
                    s.vx = cos(ang) * 260; s.vy = sin(ang) * 260; s.life = 34f / 260; s.look = "pellet"; s.hm = "first"; s.m = fx.mult * 0.2f; s.E = E(PUSH(80, fx.x));
                }
                boom(fx, "muzzle", fx.x + d * 9, fx.hand, 8, 0.3f);
                Ent e = mv(fx, "recoil", 0);
                e.x1 = fx.x - d * 5; e.dur = 0.18f;
                break;
            }
            case "ricochet": {
                Foe f = firstFoe(fx, w);
                hold(fx, "atk1", 0.2f);
                Ent s = shot(fx, "hop", 0);
                s.id = f != null ? f.id : NO; s.tx = aimX(fx, f); s.ty = f != null ? bodyY(f) : 6; s.sp = 300; s.life = 3; s.look = "bullet"; s.m = fx.mult * 0.3f;
                s.n = 0; s.lines = new ArrayList<>(); s.px = fx.x + d * 6; s.py = fx.hand;
                break;
            }
            case "counter": {
                Foe f = firstFoe(fx, w);
                float[] v = aimAt(fx.x + d * 7, fx.hand, f, 320, fx.tx, d);
                Ent s = shot(fx, "line", 0);
                s.vx = v[0]; s.vy = v[1]; s.life = 0.6f; s.look = "bullet"; s.hm = "first"; s.m = fx.mult * 0.3f; s.on = "muzzle";
                Ent e = ent(fx, "zone", "stance", 0);
                e.life = 3; e.r = 18; e.cool = coolMap(); e.list = new ArrayList<>(); e.m = fx.mult * 0.25f;
                break;
            }
            case "flare": {
                float tx = aimX(fx, firstFoe(fx, w));
                hold(fx, "atk1", 0.25f);
                Ent s = shot(fx, "arc", 0);
                s.x0 = fx.x + d * 6; s.y0 = fx.hand; s.x1 = tx; s.y1 = 30; s.T = 0.45f; s.h = 8; s.look = "flare"; s.on = "flare"; s.life = 1;
                break;
            }
            case "bounce": {
                float tx = aimX(fx, firstFoe(fx, w));
                float T = 0.45f;
                hold(fx, "atk1", 0.25f);
                Ent s = shot(fx, "ball", 0);
                s.vx = (tx - fx.x - d * 6) / T; s.vy = (0 - fx.hand) / T + 0.5f * 300 * T; s.g = 300; s.n = 3; s.rest = 0.62f; s.life = 3; s.look = "cannonball"; s.on = "shellboom"; s.m = fx.mult / 3;
                boom(fx, "muzzle", fx.x + d * 9, fx.hand, 7, 0.25f);
                break;
            }
            case "cluster": {
                float tx = aimX(fx, firstFoe(fx, w));
                hold(fx, "atk1", 0.3f);
                Ent s = shot(fx, "arc", 0);
                s.x0 = fx.x + d * 6; s.y0 = fx.hand; s.x1 = tx; s.y1 = 0; s.T = 0.75f; s.h = 34; s.look = "shell"; s.on = "cluster"; s.life = 1; s.m = fx.mult * 0.22f; s.split = 0.55f;
                break;
            }
            case "roll": {
                hold(fx, "atk1", 0.3f);
                Ent s = shot(fx, "roll", 0.05f);
                s.x = fx.x + d * 8; s.y = 0; s.sp = 55; s.dist = 60; s.life = 1.4f; s.look = "ironball"; s.hm = "roll"; s.m = fx.mult * 0.3f; s.r = 5; s.rot = 0;
                boom(fx, "muzzle", fx.x + d * 9, 5, 9, 0.3f);
                break;
            }
            case "missiles": {
                List<Foe> list = targets(fx, w);
                hold(fx, "atk0", 0.35f);
                for (int i = 0; i < 4; i++) {
                    Foe f = list.isEmpty() ? null : list.get(i % list.size());
                    float ang = PI / 2 + (i - 1.5f) * 0.28f * -d;
                    Ent s = shot(fx, "home", i * 0.08f);
                    s.x = fx.x - d * 2; s.y = 16; s.vx = cos(ang) * 95; s.vy = sin(ang) * 95; s.sp = 95; s.turn = 6.5f; s.delay = 0.2f; s.id = f != null ? f.id : NO;
                    s.fbx = fx.tx; s.life = 2.2f; s.look = "missile"; s.hm = "first"; s.m = fx.mult * 0.3f; s.on = "missileboom"; s.r = 4;
                }
                break;
            }
            case "airraid": {
                ent(fx, "strike", "plane", 0).life = 1.5f;
                for (int i = 0; i < 6; i++) {
                    Ent s = shot(fx, "fall", 0.3f + i * 0.12f);
                    s.x = fx.x + d * (8 + i * 12); s.y = 40; s.vx = d * 12; s.sp = 95; s.look = "bomb"; s.on = "bombboom"; s.life = 2; s.m = fx.mult * 0.25f;
                }
                break;
            }
            case "turret": {
                Ent e = ent(fx, "pet", "turret", 0);
                e.x = fx.x + d * 8; e.y = 14; e.vy = 0; e.face = d; e.life = 5; e.cd = 0.5f; e.m = fx.mult * 0.08f; e.fire = -1;
                break;
            }
            case "tesla": {
                Ent e = ent(fx, "pet", "coil", 0);
                e.x = fx.x + d * 10; e.y = 0; e.face = d; e.life = 4.2f; e.cd = 0.4f; e.m = fx.mult * 0.07f; e.arcs = new ArrayList<>(); e.zapT = -1;
                break;
            }
            case "mech": {
                float tx = aimX(fx, firstFoe(fx, w));
                Ent e = ent(fx, "pet", "mech", 0);
                e.x = fx.boss ? tx - d * 8 : tx - d * 4; e.y = 60; e.face = d; e.life = 4.2f; e.landed = false; e.cd = 0.4f; e.punch = -1; e.m = fx.mult * 0.15f; e.mi = fx.mult * 0.4f;
                break;
            }
            case "drones": {
                List<Foe> list = targets(fx, w);
                for (int i = 0; i < 3; i++) {
                    Foe f = list.isEmpty() ? null : list.get(i % list.size());
                    Ent e = ent(fx, "pet", "drone", i * 0.1f);
                    e.x = fx.x; e.y = 14; e.face = d; e.life = 3.6f; e.cd = 0.5f + i * 0.15f; e.id = f != null ? f.id : NO; e.off = (i - 1) * 5; e.m = fx.mult * 0.07f; e.laser = -1; e.lx = 0;
                }
                break;
            }
            case "sweep": {
                hold(fx, "atk1", 0.9f);
                Ent e = ent(fx, "beam", "sweep", 0);
                e.life = 0.95f; e.hits = new HashSet<>(); e.m = fx.mult * 0.6f; e.ex = fx.x + d * 8;
                break;
            }
            case "flamer": {
                hold(fx, "atk1", 1.5f);
                Ent e = ent(fx, "beam", "flame", 0);
                e.life = 1.5f; e.acc = 0.25f; e.m = fx.mult / 7;
                break;
            }
            case "overheat": {
                float len = clamp(Math.abs(aimX(fx, firstFoe(fx, w)) - fx.x) + 8, 16, 40);
                hold(fx, "atk1", 0.3f);
                Ent e = ent(fx, "beam", "vent", 0);
                e.life = 0.4f; e.len = len; e.m = fx.mult * 0.4f;
                ent(fx, "zone", "heat", 0).life = 4;
                w.buff("fire", 4);
                break;
            }
            case "sticky": {
                Foe f = firstFoe(fx, w);
                hold(fx, "atk2", 0.25f);
                Ent s = shot(fx, "arc", 0);
                s.x0 = fx.x + d * 5; s.y0 = fx.hand; s.x1 = aimX(fx, f); s.y1 = f != null ? bodyY(f) : 3; s.T = 0.3f; s.h = 10; s.look = "bomb"; s.on = "stick";
                s.id = f != null ? f.id : NO; s.life = 3; s.fuse = 2.0f; s.m = fx.mult;
                break;
            }
            case "rail": {
                hold(fx, "atk0", 0.45f);
                Ent r = mv(fx, "recoil", 0.45f);
                r.x1 = fx.x - d * 6; r.dur = 0.2f;
                Ent e = ent(fx, "beam", "rail", 0);
                e.life = 1.35f; e.m = fx.mult; e.fired = false; e.blown = false;
                break;
            }
            case "frag": {
                float tx = aimX(fx, firstFoe(fx, w));
                float T = 0.42f;
                hold(fx, "atk2", 0.25f);
                Ent s = shot(fx, "ball", 0);
                s.vx = (tx - d * 6 - fx.x) / T; s.vy = (0 - fx.hand) / T + 0.5f * 300 * T; s.g = 300; s.n = 1; s.rest = 0.4f; s.fuse = 0.75f; s.life = 3; s.look = "grenade"; s.on = "frag"; s.m = fx.mult;
                break;
            }

            // ── 마법사 ──
            case "orb": {
                hold(fx, "atk1", 0.25f);
                Ent s = shot(fx, "line", 0.05f);
                s.vx = d * 45; s.life = 1.35f; s.look = "orb"; s.on = "orbpop"; s.zap = 0; s.m = fx.mult; s.arcs = new ArrayList<>();
                break;
            }
            case "fireball": {
                Foe f = firstFoe(fx, w);
                float[] v = aimAt(fx.x + d * 6, fx.hand, f, 130, fx.tx, d);
                hold(fx, "atk1", 0.25f);
                Ent s = shot(fx, "line", 0);
                s.vx = v[0]; s.vy = v[1]; s.life = 1.2f; s.look = "fireball"; s.hm = "first"; s.on = "fireboom"; s.m = fx.mult; s.r = 4;
                break;
            }
            case "firering": {
                float tx = aimX(fx, firstFoe(fx, w));
                hold(fx, "atk0", 0.35f);
                Ent e = ent(fx, "zone", "ring", 0);
                e.x = tx + d * 4; e.r = 16; e.life = 3.2f; e.tick = 0.5f; e.acc = 0.2f; e.m = fx.mult * 0.16f;
                break;
            }
            case "phoenix": {
                Ent e = ent(fx, "pet", "phoenix", 0);
                e.x = fx.x - d * 22; e.y = 18; e.face = d; e.life = 1.9f; e.hits = new HashSet<>(); e.m = fx.mult * 0.8f;
                break;
            }
            case "meteor": {
                Ent e = ent(fx, "strike", "meteor", 0);
                e.x = aimX(fx, firstFoe(fx, w)); e.life = 1.5f; e.m = fx.mult;
                hold(fx, "atk0", 0.6f);
                break;
            }
            case "geyser": {
                hold(fx, "atk0", 0.3f);
                Ent e = ent(fx, "zone", "geyser", 0);
                e.x = aimX(fx, firstFoe(fx, w)); e.r = 12; e.life = 2.7f; e.times = new float[] { 0.5f, 1.3f, 2.1f }; e.ki = 0; e.m = fx.mult / 3;
                break;
            }
            case "nova": {
                hold(fx, "atk2", 0.3f);
                Ent e = ent(fx, "wave", "nova", 0);
                e.x = fx.x; e.life = 0.6f; e.r = 32; e.m = fx.mult;
                break;
            }
            case "blizzard": {
                hold(fx, "atk0", 0.35f);
                Ent e = ent(fx, "zone", "blizzard", 0);
                e.x = aimX(fx, firstFoe(fx, w)); e.r = 18; e.life = 3.2f; e.tick = 0.3f; e.acc = 0.1f; e.m = fx.mult / 10;
                break;
            }
            case "zero": {
                hold(fx, "atk0", 0.5f);
                Ent e = ent(fx, "wave", "zero", 0);
                e.x = fx.x; e.life = 0.8f; e.r = 44; e.m = fx.mult; e.done2 = false;
                break;
            }
            case "snowman": {
                float tx = aimX(fx, firstFoe(fx, w));
                hold(fx, "atk0", 0.3f);
                Ent e = ent(fx, "pet", "snowman", 0);
                e.x = fx.boss ? tx - d * 12 : tx - d * 10; e.y = 0; e.face = -d; e.life = 3.1f; e.m = fx.mult; e.wob = 0;
                break;
            }
            case "spikes": {
                hold(fx, "atk2", 0.4f);
                Ent e = ent(fx, "strike", "spikes", 0);
                e.life = 1.3f; e.n = 0; e.hits = new HashSet<>(); e.m = fx.mult * 0.9f; e.list = new ArrayList<>();
                break;
            }
            case "chain": {
                hold(fx, "atk1", 0.3f);
                Ent e = ent(fx, "beam", "zap", 0);
                e.life = 0.75f; e.list = new ArrayList<>(); e.n = 0; e.hits = new HashSet<>(); e.m = fx.mult * 0.45f; e.px = fx.x + d * 6; e.py = fx.hand;
                break;
            }
            case "storm": {
                hold(fx, "atk0", 0.3f);
                Ent e = ent(fx, "zone", "storm", 0);
                e.x = along(fx, aimX(fx, firstFoe(fx, w)), 0, fx.reach); e.life = 3.2f; e.tick = 0.45f; e.acc = 0.1f; e.m = fx.mult * 0.16f; e.list = new ArrayList<>();
                break;
            }
            case "vortex": {
                hold(fx, "atk0", 0.35f);
                Ent e = ent(fx, "zone", "vortex", 0);
                e.x = aimX(fx, firstFoe(fx, w)); e.life = 2.6f; e.tick = 0.4f; e.acc = 0; e.m = fx.mult * 0.06f; e.mb = fx.mult * 0.5f; e.burst = false;
                break;
            }
            case "sparks": {
                float tx = aimX(fx, firstFoe(fx, w));
                hold(fx, "atk1", 0.25f);
                for (int i = 0; i < 6; i++) {
                    // 둘은 목표로, 나머지는 제멋대로
                    float T = 0.45f;
                    float vx = i < 2 ? (tx - fx.x) / T + R(-10, 10) : d * R(25, 95);
                    Ent s = shot(fx, "spark", i * 0.04f);
                    s.vx = vx; s.vy = i < 2 ? 70 : R(40, 110); s.g = 260; s.life = 2; s.look = "spark"; s.hm = "contact"; s.cool = coolMap(); s.cd = 0.4f; s.m = fx.mult * 0.08f;
                    s.E = E(st("stun", 0.15f)); s.r = 3;
                }
                break;
            }
            case "lift": {
                hold(fx, "atk0", 0.5f);
                Ent e = ent(fx, "wave", "lift", 0);
                e.x = fx.x; e.life = 1.9f; e.r = 46; e.m = fx.mult; e.ids = new int[0]; e.hit = 0;
                break;
            }
            case "skeletons": {
                List<Foe> list = targets(fx, w);
                for (int i = 0; i < 3; i++) {
                    Foe f = list.isEmpty() ? null : list.get(i % list.size());
                    float x = (f != null ? f.x : fx.tx) - d * (7 + 5 * (i >> 1)) * (i == 1 ? -1 : 1);
                    Ent e = ent(fx, "pet", "skel", i * 0.15f);
                    e.x = fx.boss ? aimX(fx, f) - d * (8 + i * 6) : x; e.y = 0; e.face = d; e.life = 3.9f; e.cd = 0.6f; e.m = fx.mult * 0.08f; e.slash = -1;
                }
                hold(fx, "atk0", 0.4f);
                break;
            }
            case "drain": {
                hold(fx, "atk1", 2.2f);
                List<Foe> list = first(targets(fx, w), 2);
                Ent e = ent(fx, "beam", "drain", 0);
                e.life = 2.2f; e.ids = new int[list.size()];
                for (int i = 0; i < list.size(); i++) e.ids[i] = list.get(i).id;
                e.acc = 0; e.m = fx.mult / 18;
                break;
            }
            case "bones": {
                Foe f = firstFoe(fx, w);
                hold(fx, "atk0", 0.3f);
                Ent e = ent(fx, "zone", "bones", 0);
                e.id = f != null ? f.id : NO; e.x = aimX(fx, f); e.y = f != null ? f.y : 0; e.life = 2.2f; e.tick = 0.25f; e.acc = 0; e.m = fx.mult / 9; e.ang = 0;
                break;
            }
            case "link": {
                hold(fx, "atk1", 0.35f);
                List<Foe> list = first(targets(fx, w), 4);
                Ent e = ent(fx, "strike", "link", 0);
                e.ids = new int[list.size()];
                e.pts = new ArrayList<>();
                for (int i = 0; i < list.size(); i++) { e.ids[i] = list.get(i).id; e.pts.add(new float[] { list.get(i).x, bodyY(list.get(i)) }); }
                e.life = 3.6f; e.m = fx.mult * 0.3f; e.hit = 0;
                break;
            }
            case "hex": {
                hold(fx, "atk0", 0.4f);
                List<Foe> list = first(targets(fx, w), 3);
                for (int i = 0; i < list.size(); i++) {
                    Foe f = list.get(i);
                    Ent e = ent(fx, "strike", "hex", i * 0.08f);
                    e.id = f.id; e.x = f.x; e.y = f.y; e.s = f.s; e.life = 0.8f; e.m = fx.mult * 0.4f;
                }
                break;
            }
            default:
                break;
        }
    }

    /* ───────────── 조각 진행 ───────────── */

    /* ── mv: 용사 움직임 ── */

    private static boolean stepMv(Ent e, Fx fx, float dt, World w) {
        final int d = fx.dir;
        final float t = e.age;
        switch (e.mode) {
            case "pose":
                // 제자리 동작 (시전 자세 · 내뿜기): 움직이지 않고 맞을 수도 있다
                if (t >= e.dur) return false;
                setMv(fx, fx.ox, 0, e.pose);
                fx.mv.hold = true;
                return true;
            case "recoil": {
                float D = e.dur > 0 ? e.dur : 0.15f;
                if (t >= D) return false;
                setMv(fx, lerp(e.x0, e.x1, easeOut(t / D)), 0, "atk2");
                return true;
            }
            case "dash": {
                if (t < 0.08f) { setMv(fx, e.x0 - d, 0, "atk0"); return true; }
                if (t < 0.22f) {
                    float x = lerp(e.x0, e.x1, easeOut((t - 0.08f) / 0.14f));
                    trailAdd(e, fx, x, 0);
                    setMv(fx, x, 0, "atk1");
                    return true;
                }
                if (e.hit == 0) {
                    e.hit = fx.t;
                    w.hit(Math.min(e.x0, e.x1) - 4, Math.max(e.x0, e.x1) + 4, e.m, fx, E(PUSH(45, e.x0)));
                    w.shake(2);
                    boom(fx, "slash", e.x1 + d * 5, 9, 10, 0.3f);
                }
                if (t < 0.4f) { setMv(fx, e.x1, 0, "atk2"); return true; }
                if (fx.boss && t < 0.6f) { setMv(fx, lerp(e.x1, e.x0, easeOut((t - 0.4f) / 0.2f)), 0, "walk1", 1, -d); return true; }
                return t < 0.65f;
            }
            case "rush": {
                float run = Math.max(0.25f, Math.abs(e.x1 - e.x0) / 110);
                if (t < 0.1f) { setMv(fx, e.x0 - d * 2, 0, "atk0"); return true; }
                if (t < 0.1f + run) {
                    float x = lerp(e.x0, e.x1, (t - 0.1f) / run);
                    float dx = x - (Float.isNaN(e.px) ? e.x0 : e.px);
                    e.px = x;
                    // 방패 앞의 적을 함께 밀고 간다
                    if (dx * d > 0) w.move(Math.min(x + d * 2, x + d * 12), Math.max(x + d * 2, x + d * 12), dx);
                    if (rnd() < 0.5f) bit(fx, x - d * 3, 1, -d * R(10, 30), R(5, 15), 0.3f, 0xffd8d0c0);
                    setMv(fx, x, 0, floor(t * 14) % 2 != 0 ? "walk0" : "walk1");
                    return true;
                }
                if (e.hit == 0) {
                    e.hit = fx.t;
                    w.hit(Math.min(e.x1 - d * 4, e.x1 + d * 16), Math.max(e.x1 - d * 4, e.x1 + d * 16), e.m, fx, E(st("stun", 1.2f), PUSH(70, e.x1)));
                    w.shake(3);
                    boom(fx, "shield", e.x1 + d * 8, 7, 9, 0.35f);
                }
                if (t < 0.35f + run) { setMv(fx, e.x1, 0, "atk2"); return true; }
                if (fx.boss && t < 0.6f + run) { setMv(fx, lerp(e.x1, e.x0, (t - 0.35f - run) / 0.25f), 0, "walk1", 1, -d); return true; }
                return false;
            }
            case "spin": {
                float D = 1.2f;
                if (t >= D + (fx.boss ? 0.3f : 0)) return false;
                float x;
                if (t < D) {
                    x = lerp(e.x0, e.x1, clamp(t / (D * 0.85f), 0, 1));
                    e.acc += dt;
                    if (e.acc >= 0.2f) {
                        e.acc -= 0.2f;
                        w.hit(x - 14, x + 14, e.m / 6, fx, E(PUSH(25, x)));
                    }
                    if (rnd() < 0.4f) bit(fx, x + R(-14, 14), R(3, 14), R(-20, 20), R(10, 30), 0.35f, fx.c, 1, 120);
                } else {
                    x = lerp(e.x1, e.x0, (t - D) / 0.3f);
                }
                e.cx = x;
                setMv(fx, x, 0, t < D ? "atk1" : "walk1", 1, floor(t / 0.06f) % 2 != 0 ? -d : d);
                return true;
            }
            case "hop": {
                // 뛰어올라(0.18초) 공중에 머물며 적을 끌어모은 뒤, 끝날 때 내려찍는다
                float UP = 0.18f;
                float DROP = 0.1f;
                if (t >= e.dur + 0.15f) return false;
                float y;
                String pose;
                if (t < UP) { y = e.h * easeOut(t / UP); pose = "walk1"; }
                else if (t < e.dur - DROP) { y = e.h + sin((t - UP) * 14) * 1.2f; pose = "atk0"; }
                else if (t < e.dur) { float u = (t - e.dur + DROP) / DROP; y = e.h * (1 - easeIn(u)); pose = "atk1"; trailAdd(e, fx, e.x0, y); }
                else { y = 0; pose = "atk2"; }
                setMv(fx, e.x0, Math.max(0, y), pose);
                return true;
            }
            case "dive": {
                float UP_T = 0.22f;
                float AIR = 0.28f;
                float DOWN = 0.12f;
                if (t < UP_T) {
                    float u = t / UP_T;
                    float x = lerp(e.x0, e.x1, 0.15f * u);
                    trailAdd(e, fx, x, 70 * easeIn(u));
                    setMv(fx, x, 70 * easeIn(u), "walk1");
                    return true;
                }
                if (t < UP_T + AIR) { setMv(fx, e.x1 - d * 12, 70, "atk0", 0); return true; }
                if (t < UP_T + AIR + DOWN) {
                    float u = (t - UP_T - AIR) / DOWN;
                    float x = lerp(e.x1 - d * 12, e.x1, u);
                    float y = 60 * (1 - u);
                    trailAdd(e, fx, x, y);
                    setMv(fx, x, y, "atk1");
                    return true;
                }
                if (e.hit == 0) {
                    e.hit = fx.t;
                    w.hit(e.x1 - 14, e.x1 + 14, e.m * 0.7f, fx, E(UP(110), PUSH(40, e.x1)));
                    w.shake(5);
                    boom(fx, "fire", e.x1, 3, 15, 0.55f);
                    spray(fx, e.x1, 2, 12, fx.c2, 60, 90, 0.6f);
                    Ent z = ent(fx, "zone", "burn", 0);
                    z.x = e.x1; z.r = 14; z.life = 3; z.tick = 0.5f; z.acc = 0; z.m = (e.m * 0.3f) / 6;
                }
                float end = UP_T + AIR + DOWN;
                if (t < end + 0.3f) { setMv(fx, e.x1, 0, "atk2"); return true; }
                if (fx.boss && t < end + 0.65f) {
                    float u = (t - end - 0.3f) / 0.35f;
                    setMv(fx, lerp(e.x1, e.x0, u), 14 * hump(u), "walk1", 1, -d);
                    return true;
                }
                return t < end + 0.6f;
            }
            case "blink": {
                float gap = 0.15f;
                int n = e.ids.length;
                int k = floor(t / gap);
                if (k >= n) {
                    if (fx.boss && t < n * gap + 0.3f) {
                        if (!e.home) { e.home = true; e.lines.add(new float[] { e.cur, e.x0, fx.t }); e.cur = e.x0; }
                        setMv(fx, e.x0, 0, "idle0", 1, d);
                        return true;
                    }
                    return t < n * gap + 0.35f;
                }
                if (k != e.n) {
                    e.n = k;
                    Foe f = w.foe(e.ids[k]);
                    float tx = f != null ? f.x : e.cur + d * 10;
                    float from = e.cur;
                    float to;
                    if (fx.boss) to = tx - d * (6 + (k % 2) * 8);
                    else if (e.single) to = tx + (k % 2 != 0 ? 1 : -1) * d * 7;
                    else to = tx - sgnOr(tx - from, d) * 6;
                    to = inside(w, to);
                    e.lines.add(new float[] { from, to, fx.t });
                    e.cur = to;
                    e.face = sgnOr(tx - to, d);
                    if (f != null) {
                        w.hitOne(e.ids[k], e.m * 0.45f, fx, E(st("bleed", 2, 0, 0.03f)));
                        w.heal(0.015f);
                        boom(fx, "blood", tx, f.y + 7, 8, 0.3f);
                    }
                }
                setMv(fx, e.cur, 0, t - k * gap < 0.05f ? "atk0" : "atk1", 1, e.face);
                return true;
            }
            case "iai": {
                if (t < 0.35f) {
                    setMv(fx, e.x0, 0, "atk0");
                    if (rnd() < 0.6f) bit(fx, e.x0 + R(-6, 6), 1, 0, R(10, 25), 0.4f, fx.c2);
                    return true;
                }
                if (e.flash == 0) { e.flash = fx.t; w.shake(1); }
                if (t < 0.8f) { setMv(fx, e.x1, 0, "atk2", 1, d); return true; }
                if (e.hit == 0) {
                    e.hit = fx.t;
                    w.hit(Math.min(e.x0, e.x1) - 2, Math.max(e.x0, e.x1) + 2, e.m, fx, NONE);
                    w.shake(4);
                    e.cuts = new float[7];
                    for (int k = 0; k < 7; k++) e.cuts[k] = lerp(e.x0, e.x1, (k + 0.5f) / 7) + R(-2, 2);
                }
                if (fx.boss && t < 1.05f) { setMv(fx, t < 0.95f ? e.x1 : e.x0, 0, "idle0", 1, d); return true; }
                return t < 1.15f;
            }
            case "tele": {
                if (t < e.at) { setMv(fx, e.x0, 0, "atk2"); return true; }
                if (t < e.at + 0.08f) {
                    if (!e.gone) { e.gone = true; spray(fx, e.x0, 8, 10, fx.c, 30, 40, 0.4f, 0); }
                    setMv(fx, e.x0, 0, "atk2", 0);
                    return true;
                }
                if (e.hit == 0 && t >= e.at + 0.1f) {
                    e.hit = fx.t;
                    blast(fx, w, e.sx, 18, e.m, E(PUSH(60, e.sx)), "arcane", 3);
                }
                if (t < e.at + 0.45f) { setMv(fx, e.x1, 0, "atk1"); return true; }
                if (fx.boss && t < e.at + 0.6f) { setMv(fx, e.x0, 0, "idle0", t < e.at + 0.5f ? 0 : 1); return true; }
                return t < e.at + 0.55f;
            }
            case "vault": {
                float D = 0.62f;
                if (t < D) {
                    float u = t / D;
                    float x = lerp(e.x0, e.x1, u);
                    float y = 24 * hump(u);
                    trailAdd(e, fx, x, y);
                    setMv(fx, x, y, "walk1");
                    float[] marks = { 0.3f, 0.5f, 0.7f };
                    while (e.drops < 3 && u >= marks[e.drops]) {
                        Ent s = shot(fx, "fall", 0);
                        s.x = x; s.y = y + 8; s.vx = d * 8; s.sp = 70; s.look = "feather"; s.on = "featherboom"; s.life = 2; s.m = e.m * 0.3f;
                        e.drops += 1;
                    }
                    return true;
                }
                if (e.hit == 0) {
                    e.hit = fx.t;
                    w.hit(e.x1 - 8, e.x1 + 8, e.m * 0.1f, fx, NONE);
                    boom(fx, "holy", e.x1, 2, 9, 0.35f);
                }
                if (t < D + 0.2f) { setMv(fx, e.x1, 0, "atk2"); return true; }
                if (fx.boss && t < D + 0.75f) {
                    float u = (t - D - 0.2f) / 0.55f;
                    setMv(fx, lerp(e.x1, e.x0, u), 18 * hump(u), "walk1", 1, -d);
                    return true;
                }
                return t < D + 0.5f;
            }
            case "flip": {
                float D = 0.5f;
                if (t < D) {
                    float u = t / D;
                    float x = lerp(e.x0, e.x1, easeOut(u));
                    float y = 16 * hump(u);
                    setMv(fx, x, y, u < 0.45f ? "walk1" : "atk1", 1, d);
                    if (!e.fired && u >= 0.45f) {
                        e.fired = true;
                        List<Foe> list = w.foes(x, fx.reach + 20);
                        for (int i = 0; i < 3; i++) {
                            Foe f = list.isEmpty() ? null : list.get(i % list.size());
                            float[] v = aimAt(x + d * 5, y + 11, f, 200, fx.tx + d * i * 6, d);
                            Ent s = shot(fx, "line", i * 0.04f);
                            s.x = x + d * 5; s.y = y + 11; s.vx = v[0]; s.vy = v[1]; s.life = v[2] + 0.3f; s.look = "arrow"; s.hm = "first"; s.m = e.m * 0.45f;
                        }
                        Ent b = ent(fx, "boom", "wind", 0);
                        b.x = e.x0; b.y = 1; b.r = 8; b.life = 0.35f;
                    }
                    return true;
                }
                if (fx.boss && t < D + 0.45f) { setMv(fx, lerp(e.x1, e.x0, (t - D) / 0.45f), 0, floor(t * 10) % 2 != 0 ? "walk0" : "walk1", 1, d); return true; }
                return false;
            }
            case "twirl": {
                float D = 0.9f;
                if (t >= D) return false;
                int k = floor(t / (D / 8));
                int face = k % 2 != 0 ? -d : d;
                if (k != e.n) {
                    e.n = k;
                    Ent s = shot(fx, "line", 0);
                    s.x = e.x0 + face * 7; s.y = fx.hand; s.vx = face * 260; s.life = 0.28f; s.look = "bullet"; s.hm = "first"; s.m = e.m * 0.16f; s.on = "muzzle";
                    Ent b = ent(fx, "boom", "muzzle", 0);
                    b.x = e.x0 + face * 8; b.y = fx.hand; b.r = 5; b.life = 0.1f;
                }
                setMv(fx, e.x0, 0, "atk1", 1, face);
                return true;
            }
            default:
                return false;
        }
    }

    private static void drawMv(Ent e, Fx fx, Painter g) {
        final int d = fx.dir;
        // 잔상
        if (e.trail != null) {
            for (float[] p : e.trail) {
                float a = 0.38f * fade((fx.t - p[2]) / 0.3f);
                if (a > 0.02f) g.hero(p[0], p[1], d < 0, fx.c, a, "atk1");
            }
        }
        Mv m = fx.mv;
        switch (e.mode) {
            case "dash": {
                if (e.age > 0.08f && e.age < 0.45f) {
                    float a = e.age < 0.22f ? 1 : fade((e.age - 0.22f) / 0.2f);
                    float x0 = Math.min(e.x0, m != null ? m.x : e.x1);
                    float x1 = Math.max(e.x0, m != null ? m.x : e.x1);
                    for (int yy : new int[] { 5, 9, 13 }) g.line(x0, yy, x1, yy, yy == 9 ? fx.c2 : fx.c, a * (yy == 9 ? 0.75f : 0.3f));
                    if (m != null) g.glow(m.x, 9, 7, fx.c, 0.35f * a);
                }
                break;
            }
            case "rush": {
                if (m != null && e.hit == 0) {
                    float x = m.x + d * 6;
                    g.px(x - (d > 0 ? 0 : 2), 2, 3, 11, 0xff5a6a8a, 1);
                    g.px(x - (d > 0 ? 0 : 2) + (d > 0 ? 1 : 0), 3, 2, 9, fx.c, 1);
                    g.px(x, 7, 1, 2, fx.c2, 1);
                    g.glow(x + d * 2, 8, 10, fx.c, 0.55f);
                }
                break;
            }
            case "spin": {
                if (!Float.isNaN(e.cx) && e.age < 1.2f) {
                    float phi = e.age * 26;
                    g.ring(e.cx, 9, 14, 5, fx.c, 0.35f);
                    for (float off : new float[] { 0, PI }) {
                        for (int j = 0; j < 7; j++) {
                            float ang = phi + off - j * 0.22f;
                            g.px(e.cx + cos(ang) * 14, 9 + sin(ang) * 5, j < 2 ? 2 : 1, 1, j < 2 ? fx.c2 : fx.c, 1 - j / 8f);
                        }
                    }
                    g.glow(e.cx, 9, 18, fx.c, 0.45f);
                }
                break;
            }
            case "dive": {
                float t = e.age;
                if (t > 0.15f && t < 0.62f) {
                    // 내리꽂힐 자리: 그림자 · 과녁
                    float u = clamp((t - 0.15f) / 0.47f, 0, 1);
                    g.ring(e.x1, 1, 4 + 8 * u, 1 + 1.5f * u, fx.c, 0.4f + 0.5f * u);
                    g.px(e.x1 - 6 * u, 0, 12 * u, 1, 0xff000000, 0.35f);
                    g.glow(e.x1, 2, 8 + 6 * u, fx.c, 0.35f * u);
                }
                if (m != null && t > 0.5f && t < 0.62f) {
                    g.line(m.x - d * 2, m.y + 30, m.x, m.y + 4, fx.c2, 0.9f);
                    g.glow(m.x, m.y + 8, 10, fx.c, 0.8f);
                }
                break;
            }
            case "blink": {
                for (float[] l : e.lines) {
                    float a = fade((fx.t - l[2]) / 0.25f);
                    if (a <= 0) continue;
                    g.line(l[0], 9, l[1], 9, fx.c, a);
                    g.line(l[0], 10, l[1], 10, fx.c2, a * 0.6f);
                    g.hero(l[0], 0, d < 0, fx.c, a * 0.5f, "atk0");
                    g.glow(l[1], 9, 9, fx.c, 0.6f * a);
                }
                break;
            }
            case "iai": {
                float t = e.age;
                if (t < 0.35f) {
                    g.glow(e.x0 + d * 4, 10, 6 + 14 * (t / 0.35f), fx.c2, 0.5f * (t / 0.35f));
                    g.line(e.x0 - d * 3, 9, e.x0 + d * 6, 11, fx.c2, 0.6f);
                } else if (e.flash != 0 && fx.t - e.flash < 0.2f) {
                    float a = fade((fx.t - e.flash) / 0.2f);
                    g.line(e.x0, 10, e.x1, 10, WHITE, a);
                    g.line(e.x0, 9, e.x1, 9, fx.c2, a * 0.7f);
                    g.glow((e.x0 + e.x1) / 2, 10, 24, fx.c2, 0.6f * a);
                }
                if (e.cuts != null) {
                    float a = fade((fx.t - e.hit) / 0.35f);
                    for (float cx : e.cuts) {
                        g.line(cx - 4, 3, cx + 4, 15, WHITE, a);
                        g.line(cx - 3, 3, cx + 5, 15, fx.c, a * 0.6f);
                        g.glow(cx, 9, 7, fx.c2, 0.5f * a);
                    }
                }
                break;
            }
            case "tele": {
                float t = e.age;
                if (t >= e.at - 0.05f && t < e.at + 0.35f) {
                    float u = clamp((t - e.at) / 0.35f, 0, 1);
                    g.ring(e.x1, 1, 4 + 10 * u, 1 + 3 * u, fx.c, fade(u));
                    g.ring(e.x0, 1, 10 * (1 - u) + 2, 3 * (1 - u) + 1, fx.c2, fade(u) * 0.7f);
                    g.glow(e.x1, 8, 12, fx.c, 0.7f * fade(u));
                }
                break;
            }
            case "vault": {
                if (m != null && e.age < 0.62f) {
                    int flap = floor(e.age * 16) % 2;
                    for (int s = -1; s <= 1; s += 2) {
                        float bx = m.x - d * 3;
                        for (int k = 0; k < 4; k++) g.px(bx - d * (2 + k * 2), m.y + 12 + (flap != 0 ? k : -k * 0.5f), 2, 1, k % 2 != 0 ? fx.c2 : fx.c, 0.9f);
                    }
                    g.glow(m.x - d * 4, m.y + 12, 8, fx.c, 0.35f);
                }
                break;
            }
            case "hop": {
                if (m != null) g.glow(m.x, 2, 8, fx.c, 0.4f);
                break;
            }
            case "pose": {
                if (!"sweep".equals(fx.mech) && !"flamer".equals(fx.mech) && !"drain".equals(fx.mech) && e.age < 0.3f) g.glow(fx.ox + fx.dir * 6, fx.hand, 7, fx.c, 0.5f * fade(e.age / 0.3f));
                break;
            }
            default:
                break;
        }
    }

    /* ── proj: 투사체 ── */

    private static boolean stepProj(Ent e, Fx fx, float dt, World w) {
        e.life -= dt;
        switch (e.mode) {
            case "line":
                e.x += e.vx * dt;
                e.y += e.vy * dt;
                if ("orb".equals(e.look)) orbZap(e, fx, dt, w);
                if (e.y <= 0) { e.y = 0; return land(e, fx, w); }
                break;
            case "zig": {
                e.x += e.vx * dt;
                float ph = (e.age / 0.12f) % 2;
                e.y = 3 + 13 * (ph < 1 ? ph : 2 - ph);
                if (rnd() < 0.5f) bit(fx, e.x, e.y, 0, 0, 0.2f, fx.c);
                break;
            }
            case "arc": {
                float u = Math.min(1, e.age / e.T);
                e.x = lerp(e.x0, e.x1, u);
                e.y = lerp(e.y0, e.y1, u) + e.h * hump(u);
                if ("cluster".equals(e.on) && u >= e.split) return clusterSplit(e, fx);
                if (u >= 1) return land(e, fx, w);
                break;
            }
            case "fall":
                e.x += e.vx * dt;
                e.y -= e.sp * dt;
                if (e.y <= 0) { e.y = 0; return land(e, fx, w); }
                break;
            case "home": {
                Foe f = e.id != NO ? w.foe(e.id) : null;
                if (f == null) {
                    List<Foe> l = w.foes(e.x, 90);
                    f = l == null || l.isEmpty() ? null : l.get(0);
                    if (f != null) e.id = f.id;
                }
                if (e.age > e.delay) {
                    float tx = f != null ? f.x : (Float.isNaN(e.fbx) ? e.x + fx.dir * 20 : e.fbx);
                    float ang = (float) Math.atan2((f != null ? bodyY(f) : 0) - e.y, tx - e.x);
                    float cur = (float) Math.atan2(e.vy, e.vx);
                    float diff = ((ang - cur + PI * 3) % TAU) - PI;
                    cur += clamp(diff, -e.turn * dt, e.turn * dt);
                    e.vx = cos(cur) * e.sp;
                    e.vy = sin(cur) * e.sp;
                    e.sp = Math.min(e.sp + 160 * dt, 210);
                }
                e.x += e.vx * dt;
                e.y += e.vy * dt;
                if ("missile".equals(e.look) && rnd() < 0.8f) bit(fx, e.x - e.vx * 0.02f, e.y - e.vy * 0.02f, R(-4, 4), R(2, 8), 0.5f, 0xff9aa3b2, 1, 0, 0.7f);
                if (e.y <= 0) { e.y = 0; return land(e, fx, w); }
                break;
            }
            case "boomer": {
                float T = e.T;
                boolean out = e.age < T;
                float u = out ? e.age / T : (e.age - T) / T;
                if (out) e.x = e.x0 + fx.dir * e.L * sin((u * PI) / 2);
                else e.x = lerp(e.x0 + fx.dir * e.L, fx.ox + fx.dir * 4, easeIn(Math.min(1, u)));
                e.y = fx.hand + sin(u * PI) * 2;
                HashSet<Integer> set = out ? e.hits : e.backSet;
                for (Foe f : touching(w, e.x, e.y, e.r, false)) {
                    if (set.contains(f.id)) continue;
                    set.add(f.id);
                    w.hitOne(f.id, e.m, fx, E(PUSH(30, out ? e.x - fx.dir * 10 : e.x + fx.dir * 10)));
                    spray(fx, f.x, bodyY(f), 4, fx.c2, 30, 40, 0.3f);
                }
                if (rnd() < 0.5f) bit(fx, e.x + R(-2, 2), e.y + R(-2, 2), 0, 0, 0.3f, fx.c2);
                return e.age < T * 2;
            }
            case "ball": {
                e.vy -= e.g * dt;
                e.x += e.vx * dt;
                e.y += e.vy * dt;
                if (!Float.isNaN(e.fuse)) {
                    e.fuse -= dt;
                    if (e.fuse <= 0) return land(e, fx, w);
                }
                if (e.y <= 0) {
                    e.y = 0;
                    if ("shellboom".equals(e.on)) blast(fx, w, e.x, 10, e.m, E(UP(50)), "smoke", 2);
                    if (e.n <= 0) {
                        if (!Float.isNaN(e.fuse)) { e.vy = 0; e.vx *= 0.8f; e.g = 0; break; }
                        return land(e, fx, w);
                    }
                    e.n -= 1;
                    e.vy = Math.abs(e.vy) * e.rest;
                    e.vx *= 0.8f;
                }
                break;
            }
            case "roll": {
                float dx = fx.dir * e.sp * dt;
                e.x += dx;
                e.rot += dt * 12;
                e.dist -= Math.abs(dx);
                w.move(Math.min(e.x + fx.dir * 3, e.x + fx.dir * 10), Math.max(e.x + fx.dir * 3, e.x + fx.dir * 10), dx);
                for (Foe f : touching(w, e.x + fx.dir * 4, 4, e.r, false)) {
                    if (e.hits.contains(f.id)) continue;
                    e.hits.add(f.id);
                    w.hitOne(f.id, e.m, fx, NONE);
                }
                if (rnd() < 0.6f) bit(fx, e.x - fx.dir * 5, 1, -fx.dir * R(5, 20), R(5, 15), 0.4f, 0xffb8a68a);
                if (e.dist <= 0 || e.life <= 0) {
                    blast(fx, w, e.x, 14, fx.mult * 0.7f, E(UP(90)), "fire", 4);
                    return false;
                }
                return true;
            }
            case "orbit": {
                e.ang += e.spin * dt;
                float cx = fx.ox;
                e.x = cx + cos(e.ang) * e.rx;
                e.y = e.cy + sin(e.ang) * e.ry;
                break;
            }
            case "spark": {
                e.vy -= e.g * dt;
                e.x += e.vx * dt;
                e.y += e.vy * dt;
                if (e.y <= 0) {
                    e.y = 0;
                    e.vy = R(50, 100);
                    e.vx = e.vx * 0.7f + R(-35, 35);
                }
                break;
            }
            case "hop":
                return stepHop(e, fx, dt, w);
            case "stuck":
                return e.life > 0;
            case "trap":
                return stepTrap(e, fx, dt, w);
            case "mine":
                return stepMine(e, fx, dt, w);
            case "stick": {
                Foe f = e.id != NO ? w.foe(e.id) : null;
                if (f != null) { e.x = f.x; e.y = bodyY(f) + 2; } else if (e.y > 0) e.y = Math.max(0, e.y - 60 * dt);
                e.fuse -= dt;
                if (e.fuse <= 0) {
                    blast(fx, w, e.x, 16, e.m, E(UP(110), PUSH(50, e.x)), "fire", 5);
                    spray(fx, e.x, 4, 10, fx.c, 70, 90, 0.6f);
                    return false;
                }
                return true;
            }
            case "hang": {
                e.y = Math.max(22, e.y - 2 * dt);
                if (rnd() < 0.5f) bit(fx, e.x + R(-1, 1), e.y - 1, R(-4, 4), -R(5, 15), 0.6f, fx.c2, 1, 30);
                return e.life > 0;
            }
            default:
                break;
        }
        // 맞히기
        if ("first".equals(e.hm)) {
            // 이미 맞힌 적(갈라진 화살의 처음 과녁)은 건너뛴다
            for (Foe f : touching(w, e.x, e.y, e.r, e.useY)) {
                if (e.hits.contains(f.id)) continue;
                w.hitOne(f.id, e.m, fx, e.E);
                return impact(e, fx, w, f);
            }
        } else if ("pierce".equals(e.hm)) {
            for (Foe f : touching(w, e.x, e.y, e.r, e.useY)) {
                if (e.hits.contains(f.id)) continue;
                e.hits.add(f.id);
                w.hitOne(f.id, e.m * (1 + e.ramp * (e.hits.size() - 1)), fx, e.E);
                spray(fx, f.x, bodyY(f), 4, fx.c2, 30, 30, 0.3f);
                if ("bloom".equals(e.on)) {
                    Ent b = ent(fx, "strike", "bloom", 0.45f);
                    b.id = f.id; b.x = f.x; b.y = f.y; b.life = 0.5f; b.m = fx.mult * 0.4f;
                }
            }
        } else if ("contact".equals(e.hm)) {
            for (Foe f : touching(w, e.x, e.y, e.r, true)) {
                Float last = e.cool.get(f.id);
                if (last != null && fx.t - last < e.cd) continue;
                e.cool.put(f.id, fx.t);
                w.hitOne(f.id, e.m, fx, e.E);
                spray(fx, e.x, e.y, 3, fx.c2, 25, 25, 0.25f);
            }
        }
        if (e.life <= 0) return land(e, fx, w);
        return true;
    }

    /** 처음 닿은 적에서 */
    private static boolean impact(Ent e, Fx fx, World w, Foe f) {
        switch (e.on) {
            case "fireboom":
                blast(fx, w, e.x, 12, 0, NONE, "fire", 2);
                w.hit(e.x - 12, e.x + 12, e.m, fx, E(st("burn", 3, 0, 0.05f)));
                return false;
            case "missileboom":
                blast(fx, w, e.x, 8, e.m, NONE, "fire", 1);
                return false;
            case "split": {
                int d = fx.dir;
                for (int i = 0; i < 4; i++) {
                    float ang = (i - 1.5f) * 0.2f;
                    Ent s = shot(fx, "line", 0);
                    s.x = e.x + d * 2; s.y = e.y; s.vx = d * cos(ang) * 190; s.vy = sin(ang) * 190; s.life = 0.25f; s.look = "goldarrow"; s.hm = "first"; s.m = fx.mult * 0.25f;
                    s.hits.add(f.id);
                }
                boom(fx, "spark", e.x, e.y, 6, 0.25f);
                return false;
            }
            case "prism": {
                ArrayList<Foe> others = new ArrayList<>();
                List<Foe> l = w.foes(f.x, 44);
                if (l != null) for (Foe o : l) if (o.id != f.id && others.size() < 3) others.add(o);
                ArrayList<Seg> segs = new ArrayList<>();
                int[] cols = { fx.c, fx.c2, 0xff9fd8ff };
                for (int i = 0; i < 3; i++) {
                    Foe o = i < others.size() ? others.get(i) : null;
                    Seg s = new Seg();
                    s.x1 = o != null ? o.x : f.x + fx.dir * (14 + i * 9);
                    s.y1 = o != null ? bodyY(o) : 1;
                    s.id = o != null ? o.id : NO;
                    s.c = cols[i];
                    segs.add(s);
                }
                Ent b = ent(fx, "beam", "prism", 0);
                b.x = e.x; b.y = e.y; b.segs = segs; b.life = 0.4f; b.m = fx.mult * 0.35f; b.done2 = false;
                return false;
            }
            case "stick":
                e.mode = "stick";
                e.id = f.id;
                return true;
            case "firearrow":
                boom(fx, "fire", e.x, e.y, 6, 0.3f);
                return false;
            case "icearrow":
                boom(fx, "frost", e.x, e.y, 6, 0.3f);
                return false;
            case "boltarrow":
                boom(fx, "spark", e.x, e.y, 6, 0.3f);
                return false;
            default:
                boom(fx, "bullet".equals(e.look) || "pellet".equals(e.look) ? "hitspark" : "spark", e.x, e.y, 4, 0.2f);
                return false;
        }
    }

    /** 땅에 닿거나 다 날아갔을 때 */
    private static boolean land(Ent e, Fx fx, World w) {
        switch (e.on) {
            case "stick":
                // 점착 폭탄: 노린 적에게 붙는다 (이미 쓰러졌으면 그 자리 땅에)
                e.mode = "stick";
                if (e.id == NO || w.foe(e.id) == null) e.id = NO;
                return true;
            case "stuck":
                e.mode = "stuck";
                e.y = 0;
                e.life = 0.6f;
                w.hit(e.x - 4, e.x + 4, fx.mult * 0.1f, fx, NONE);
                boom(fx, "arcane", e.x, 1, 6, 0.3f);
                return true;
            case "trap":
                e.mode = "trap";
                e.y = 0;
                e.armT = 0.15f;
                e.life = 5;
                return true;
            case "mine":
                e.mode = "mine";
                e.y = 0;
                e.armT = 0.35f;
                e.life = 5;
                return true;
            case "net": {
                w.hit(e.x - 14, e.x + 14, e.m, fx, E(st("slow", 3, 0.7f), st("vuln", 3, 0.25f)));
                Ent z = ent(fx, "zone", "netv", 0);
                z.x = e.x; z.r = 14; z.life = 3;
                w.shake(1);
                return false;
            }
            case "cloud": {
                Ent z = ent(fx, "zone", "cloud", 0);
                z.x = e.x; z.r = 14; z.life = 3.6f; z.tick = 0.5f; z.acc = 0.3f; z.m = e.m * 0.05f;
                boom(fx, "poison", e.x, 2, 8, 0.4f);
                return false;
            }
            case "flare": {
                e.mode = "hang";
                e.life = 4.1f;
                Ent z = ent(fx, "zone", "flare", 0);
                z.src = e; z.x = e.x; z.r = 18; z.life = 4; z.tick = 0.5f; z.acc = 0.5f; z.m = fx.mult * 0.06f; z.first = true;
                return true;
            }
            case "shellboom":
                return false;
            case "featherboom":
                blast(fx, w, e.x, 7, e.m, NONE, "holy", 1);
                return false;
            case "bombboom":
                blast(fx, w, e.x, 9, e.m, E(UP(60)), "fire", 2);
                return false;
            case "bombletboom":
                blast(fx, w, e.x, 6, e.m, NONE, "fire", 1);
                return false;
            case "missileboom":
                blast(fx, w, e.x, 8, e.m, NONE, "fire", 1);
                return false;
            case "frag": {
                blast(fx, w, e.x, 10, e.m * 0.5f, NONE, "smoke", 3);
                for (int i = 0; i < 8; i++) {
                    float ang = 0.25f + (i / 7f) * (PI - 0.5f);
                    Ent s = shot(fx, "line", 0);
                    s.x = e.x; s.y = 3; s.vx = cos(ang) * R(80, 120); s.vy = sin(ang) * R(60, 110); s.life = 0.5f; s.look = "shrapnel"; s.hm = "first"; s.m = e.m * 0.08f;
                }
                return false;
            }
            case "orbpop":
                blast(fx, w, e.x, 12, e.m * 0.4f, NONE, "arcane", 1);
                return false;
            case "fireboom":
                blast(fx, w, e.x, 12, 0, NONE, "fire", 1);
                w.hit(e.x - 12, e.x + 12, e.m, fx, E(st("burn", 3, 0, 0.05f)));
                return false;
            default:
                if (("arrow".equals(e.look) || "goldarrow".equals(e.look)) && e.y <= 0.5f) boom(fx, "stuck", e.x, 0, 3, 0.6f);
                return false;
        }
    }

    /** 마력 구체: 지나가며 가까운 적을 지진다 */
    private static void orbZap(Ent e, Fx fx, float dt, World w) {
        e.zap -= dt;
        if (e.zap > 0) return;
        e.zap = 0.25f;
        e.arcs = new ArrayList<>();
        List<Foe> l = w.foes(e.x, 14);
        if (l == null) return;
        for (Foe f : l) {
            if (Math.abs(f.x - e.x) > 14) continue;
            w.hitOne(f.id, e.m * 0.1f, fx, NONE);
            e.arcs.add(new float[] { f.x, bodyY(f), fx.t });
        }
    }

    /** 집속탄: 공중에서 작은 폭탄 6개로 */
    private static boolean clusterSplit(Ent e, Fx fx) {
        for (int i = 0; i < 6; i++) {
            Ent s = shot(fx, "ball", 0);
            s.x = e.x; s.y = e.y; s.vx = fx.dir * 10 + (i - 2.5f) * 11; s.vy = R(-10, 15); s.g = 260; s.n = 0; s.rest = 0; s.life = 2; s.look = "bomblet"; s.on = "bombletboom"; s.m = e.m; s.hm = "none";
        }
        boom(fx, "spark", e.x, e.y, 8, 0.3f);
        return false;
    }

    /** 도탄: 적 사이를 튕겨 다니는 총알 */
    private static boolean stepHop(Ent e, Fx fx, float dt, World w) {
        Foe f = e.id != NO ? w.foe(e.id) : null;
        if (f != null) { e.tx = f.x; e.ty = bodyY(f); }
        float dx = e.tx - e.x;
        float dy = e.ty - e.y;
        float d = hypot(dx, dy);
        float step = e.sp * dt;
        if (d > step) {
            e.x += (dx / d) * step;
            e.y += (dy / d) * step;
            return e.life > 0;
        }
        e.lines.add(new float[] { e.px, e.py, e.tx, e.ty, fx.t });
        e.px = e.tx;
        e.py = e.ty;
        e.x = e.tx;
        e.y = e.ty;
        if (e.id != NO && f != null) {
            w.hitOne(e.id, e.m, fx, NONE);
            e.hits.add(e.id);
            e.n += 1;
            boom(fx, "hitspark", e.x, e.y, 5, 0.25f);
        }
        if (e.n >= 6) return false;
        // 다음: 아직 안 맞은 가까운 적, 보스처럼 하나뿐이면 땅을 찍고 다시
        List<Foe> near = w.foes(e.x, 40);
        if (near == null) near = Collections.emptyList();
        for (Foe o : near) {
            if (e.hits.contains(o.id)) continue;
            e.id = o.id; e.tx = o.x; e.ty = bodyY(o);
            return true;
        }
        Foe only = near.isEmpty() ? null : near.get(0);
        if (only != null && e.n < 3 && e.id != NO) {
            e.id = NO;
            e.tx = e.x + fx.dir * R(6, 12);
            e.ty = 0;
            e.backId = only.id;
            return true;
        }
        if (e.id == NO && e.backId != NO) {
            Foe b = w.foe(e.backId);
            e.backId = NO;
            if (b != null) { e.id = b.id; e.tx = b.x; e.ty = bodyY(b); return true; }
        }
        return false;
    }

    private static boolean stepTrap(Ent e, Fx fx, float dt, World w) {
        if (e.shut != 0) return fx.t - e.shut < 2.5f;
        e.armT -= dt;
        if (e.armT > 0) return true;
        if (!touching(w, e.x, 2, 4, false).isEmpty()) {
            e.shut = fx.t;
            w.hit(e.x - 5, e.x + 5, e.m, fx, E(st("root", 2.5f, 0, 0, "trap")));
            spray(fx, e.x, 3, 6, WHITE, 30, 40, 0.3f);
            w.shake(1);
            return true;
        }
        return e.life > 0;
    }

    private static boolean stepMine(Ent e, Fx fx, float dt, World w) {
        e.armT -= dt;
        boolean go = e.trig >= 0 && fx.t >= e.trig;
        if (!go && e.armT <= 0 && !touching(w, e.x, 2, 3, false).isEmpty()) go = true;
        if (!go && e.life <= 0) go = true;
        if (!go) return true;
        blast(fx, w, e.x, 9, e.m, E(UP(70)), "fire", 2);
        // 옆 지뢰도 터진다
        for (Ent o : fx.ents) {
            if (o != e && "proj".equals(o.k) && "mine".equals(o.mode) && !o.done && o.trig < 0 && Math.abs(o.x - e.x) <= 12) o.trig = fx.t + 0.12f;
        }
        return false;
    }

    private static void drawProj(Ent e, Fx fx, Painter g) {
        final int c = fx.c, c2 = fx.c2;
        final float x = e.x, y = e.y;
        float sp = hypot(e.vx, e.vy);
        if (sp == 0) sp = 1;
        final float ux = sp > 1 ? e.vx / sp : fx.dir;
        final float uy = sp > 1 ? e.vy / sp : 0;
        switch (e.look) {
            case "crescent": {
                for (int k = -5; k <= 5; k++) {
                    float th = k * 0.27f;
                    g.px(x + fx.dir * cos(th) * 7, y + sin(th) * 7, 1, 1, c, 1);
                    if (Math.abs(k) <= 3) g.px(x + fx.dir * cos(th) * 5, y + sin(th) * 5, 1, 1, c2, 1);
                }
                for (int k = 1; k < 4; k++) g.line(x - fx.dir * (6 + k * 4), y - 4 + k * 2, x - fx.dir * (2 + k * 4), y - 4 + k * 2, c, 0.35f);
                g.glow(x + fx.dir * 3, y, 12, c, 0.6f);
                break;
            }
            case "hammer":
                g.sprite("hammer", floor(e.age * 14) % 2 != 0 ? "h1" : "h0", x, y - 4, fx.dir < 0, 1);
                g.glow(x, y, 10, c, 0.6f);
                break;
            case "blade": {
                float a = e.age * 20;
                g.line(x - cos(a) * 3, y - sin(a) * 3, x + cos(a) * 3, y + sin(a) * 3, c2, 1);
                g.px(x, y, 1, 1, WHITE, 1);
                g.glow(x, y, 6, c, 0.7f);
                break;
            }
            case "magicsword":
                if ("stuck".equals(e.mode)) {
                    g.line(x - fx.dir * 4, 7, x, 0, 0xffd8c8ff, 1);
                    g.px(x - fx.dir * 4 - 1, 7, 3, 1, c, 1);
                    g.glow(x, 3, 9, c, 0.7f * fade(1 - e.life / 0.6f));
                } else {
                    g.line(x - fx.dir * 6, y + 1, x + fx.dir * 2, y - 1, 0xffe8e0ff, 1);
                    g.px(x - fx.dir * 6, y, 1, 3, c, 1);
                    g.glow(x, y, 9, c, 0.75f);
                }
                break;
            case "arrow":
            case "goldarrow":
            case "windarrow":
            case "snipe":
            case "firearrow":
            case "icearrow":
            case "lightarrow":
            case "shadowarrow":
            case "boltarrow": {
                float len = "snipe".equals(e.look) ? 8 : 5;
                int shaft = "shadowarrow".equals(e.look) ? 0xff3a2a5a : 0xffc9a26b;
                g.line(x - ux * len, y - uy * len, x - ux, y - uy, shaft, 1);
                g.px(x, y, 1, 1, 0xffeef3fa, 1);
                int col;
                switch (e.look) {
                    case "firearrow": col = 0xffff7a3d; break;
                    case "icearrow": col = 0xffbfe8ff; break;
                    case "boltarrow": col = 0xffffe066; break;
                    case "shadowarrow": col = 0xff7a5ae0; break;
                    case "goldarrow": col = 0xffffd447; break;
                    case "windarrow": col = 0xff9ff5c8; break;
                    default: col = c; break;
                }
                g.px(x - ux * len, y - uy * len + 1, 1, 1, col, 1);
                g.px(x - ux * len, y - uy * len - 1, 1, 1, col, 1);
                if ("snipe".equals(e.look)) g.line(x - ux * 20, y, x - ux * len, y, c2, 0.4f);
                if ("firearrow".equals(e.look) && rnd() < 0.7f) g.px(x - ux * 2 + R(-1, 1), y + R(0, 2), 1, 1, 0xffffe066, 1);
                g.glow(x, y, "arrow".equals(e.look) ? 4 : 6, col, 0.65f);
                break;
            }
            case "bullet":
                g.line(x - ux * 5, y - uy * 5, x - ux, y - uy, c, 0.55f);
                g.px(x, y, 1, 1, 0xfffffbe0, 1);
                g.glow(x, y, 4, c, 0.6f);
                break;
            case "pellet":
                g.px(x, y, 1, 1, 0xfffff3c4, 1);
                g.line(x - ux * 3, y - uy * 3, x, y, c, 0.5f);
                g.glow(x, y, 3, c, 0.5f);
                break;
            case "shrapnel":
                g.px(x, y, 1, 1, 0xffd8d0c0, 1);
                g.glow(x, y, 3, 0xffff9f43, 0.5f);
                break;
            case "cannonball":
            case "ironball": {
                float r = "ironball".equals(e.look) ? 5 : 2;
                g.disc(x, y + r, r, 0xff3a3f4a, 1);
                g.px(x - r * 0.4f + cos(e.rot) * r * 0.4f, y + r * 1.4f, Math.max(1, r * 0.5f), 1, 0xff8a929e, 1);
                if ("cannonball".equals(e.look)) g.px(x, y + 2 * r + 1, 1, 1, 0xffffe066, floor(e.age * 20) % 2 != 0 ? 1 : 0.3f);
                g.glow(x, y + r, r + 5, c2, 0.4f);
                break;
            }
            case "shell":
                g.disc(x, y, 1.8f, 0xff4a4f5a, 1);
                g.px(x, y + 2, 1, 1, c2, floor(e.age * 20) % 2 != 0 ? 1 : 0.3f);
                g.glow(x, y + 1, 5, c2, 0.6f);
                break;
            case "bomblet":
                g.px(x - 1, y, 2, 2, 0xff3a3f4a, 1);
                g.px(x, y + 2, 1, 1, 0xffff4d6d, floor(e.age * 16) % 2 != 0 ? 1 : 0.3f);
                g.glow(x, y + 1, 3, 0xffff9f43, 0.5f);
                break;
            case "missile":
                g.line(x - ux * 4, y - uy * 4, x, y, 0xffeef3fa, 1);
                g.px(x, y, 1, 1, 0xffff4d6d, 1);
                g.px(x - ux * 5, y - uy * 5, 1, 1, 0xffffe066, 1);
                g.glow(x - ux * 5, y - uy * 5, 5, 0xffff9f43, 0.8f);
                break;
            case "bomb": {
                float fuse = Float.isNaN(e.fuse) ? 0 : e.fuse;
                if ("stick".equals(e.mode) || "arc".equals(e.mode)) {
                    g.sprite("bomb", floor(e.age * ("stick".equals(e.mode) ? 4 + 8 * (1 - fuse / 2) : 6)) % 2 != 0 ? "b1" : "b0", x, y - 3, false, 1);
                    if ("stick".equals(e.mode)) g.glow(x, y, 4 + 6 * (1 - fuse / 2), 0xffff4d6d, 0.5f + 0.4f * (floor(e.age * 10) % 2));
                } else {
                    g.sprite("bomb", "b0", x, y, false, 1);
                    g.px(x, y + 7, 1, 2, WHITE, 0.5f);
                }
                g.glow(x, y + 2, 5, c, 0.5f);
                break;
            }
            case "grenade":
                g.sprite("grenade", "g", x, y, false, 1);
                g.glow(x, y + 2, 4, c2, 0.4f + 0.4f * (floor(e.age * 12) % 2));
                break;
            case "feather":
                g.px(x, y, 1, 3, WHITE, 1);
                g.px(x + (floor(e.age * 8) % 2 != 0 ? 1 : -1), y + 1, 1, 2, c, 1);
                g.glow(x, y + 1, 5, c, 0.7f);
                break;
            case "trap":
                g.sprite("trap", e.shut != 0 ? "shut" : "open", x, y, false, e.shut != 0 ? fade((fx.t - e.shut - 2) / 0.5f) : 1);
                if (e.shut == 0 && "trap".equals(e.mode)) g.glow(x, 1, 4, c2, 0.25f);
                if (e.shut != 0 && fx.t - e.shut < 0.3f) g.glow(x, 3, 9, WHITE, 0.8f * fade((fx.t - e.shut) / 0.3f));
                break;
            case "mine":
                g.sprite("mine", floor(e.age * (e.trig >= 0 ? 16 : 3)) % 2 != 0 ? "m1" : "m0", x, y, false, 1);
                g.glow(x, y + 2, 4, 0xffff4d6d, floor(e.age * 3) % 2 != 0 ? 0.6f : 0.15f);
                break;
            case "netball":
                g.disc(x, y, 2, 0xffd8c48a, 1);
                g.line(x - 2, y - 2, x + 2, y + 2, 0xff8a7a5a, 1);
                g.glow(x, y, 4, c, 0.4f);
                break;
            case "vial":
                g.sprite("vial", "v", x, y - 2, false, 1);
                g.glow(x, y, 5, c, 0.7f);
                break;
            case "flare": {
                boolean hang = "hang".equals(e.mode);
                g.disc(x, y, hang ? 2 : 1.3f, WHITE, 1);
                g.glow(x, y, hang ? 22 : 8, c, hang ? 0.9f : 0.8f);
                g.glow(x, y, 8, c2, 0.6f);
                if (hang) g.line(x, y + 2, x, y + 7, 0xffd8d0c0, 0.6f);
                break;
            }
            case "orb": {
                g.disc(x, y, 3, c, 0.9f);
                g.disc(x, y, 1.6f, c2, 1);
                for (int k = 0; k < 3; k++) {
                    float a = e.age * 9 + (k * TAU) / 3;
                    g.px(x + cos(a) * 5, y + sin(a) * 3, 1, 1, c2, 0.9f);
                }
                if (e.arcs != null) {
                    for (float[] arc : e.arcs) {
                        float a = fade((fx.t - arc[2]) / 0.2f);
                        if (a <= 0) continue;
                        float mx = (x + arc[0]) / 2 + R(-2, 2);
                        float my = (y + arc[1]) / 2 + R(-2, 2);
                        g.line(x, y, mx, my, c2, a);
                        g.line(mx, my, arc[0], arc[1], c, a);
                        g.glow(arc[0], arc[1], 5, c, 0.6f * a);
                    }
                }
                g.glow(x, y, 12, c, 0.8f);
                break;
            }
            case "fireball": {
                for (int k = 1; k <= 4; k++) g.disc(x - ux * k * 2, y - uy * k * 2 + R(-0.5f, 0.5f), 2.4f - k * 0.45f, k < 2 ? c2 : c, 0.7f - k * 0.12f);
                g.disc(x, y, 2.6f, c, 1);
                g.disc(x + ux * 0.6f, y, 1.4f, c2, 1);
                g.glow(x, y, 12, c, 0.85f);
                if (rnd() < 0.6f) bit(fx, x - ux * 3, y + R(-1, 1), R(-8, 8), R(5, 15), 0.35f, 0xff5a4a4a, 1, 0, 0.6f);
                break;
            }
            case "spark":
                g.px(x, y, 1, 1, WHITE, 1);
                g.px(x + R(-2, 2), y + R(-2, 2), 1, 1, c, 1);
                g.line(x, y, x + R(-3, 3), y + R(-3, 3), c, 0.6f);
                g.glow(x, y, 6, c, 0.75f);
                break;
            default:
                g.disc(x, y, 1.5f, c, 1);
                g.glow(x, y, 5, c, 0.6f);
                break;
        }
        if ("hop".equals(e.mode) && e.lines != null) {
            for (float[] l : e.lines) {
                float a = fade((fx.t - l[4]) / 0.3f);
                if (a > 0) {
                    g.line(l[0], l[1], l[2], l[3], c2, a);
                    g.glow(l[2], l[3], 5, c, 0.6f * a);
                }
            }
        }
    }

    /* ── zone: 장판 · 벽 ── */

    private static boolean tick(Ent e, float dt) {
        e.acc += dt;
        if (e.acc < e.tick) return false;
        e.acc -= e.tick;
        return true;
    }

    private static boolean stepZone(Ent e, Fx fx, float dt, World w) {
        final float t = e.age;
        switch (e.mode) {
            case "burn":
                if (tick(e, dt)) w.hit(e.x - e.r, e.x + e.r, e.m, fx, E(st("burn", 1.5f, 0, 0.03f)));
                if (rnd() < 0.5f) bit(fx, e.x + R(-e.r, e.r), 1, R(-3, 3), R(10, 25), 0.5f, rnd() < 0.5f ? fx.c : fx.c2);
                break;
            case "wall": {
                if (!e.rise) {
                    e.rise = true;
                    w.hit(e.x - 5, e.x + 5, fx.mult * 0.25f, fx, E(UP(90)));
                    spray(fx, e.x, 2, 10, 0xffb8a68a, 30, 60, 0.5f);
                    w.shake(2);
                }
                if (t < e.life - 0.3f) {
                    w.wall(e.x - 3, e.x + 3);
                    if (tick(e, dt)) w.hit(e.x - 7, e.x + 7, e.m, fx, E(PUSH(55, e.x)));
                }
                break;
            }
            case "dome":
                e.x = fx.ox;
                w.pull(e.x - e.r, e.x + e.r, e.x, -110, dt);
                if (tick(e, dt)) w.hit(e.x - e.r, e.x + e.r, e.m, fx, NONE);
                break;
            case "vines": {
                float f = Math.min(1, t / e.grow);
                float front = e.x0 + fx.dir * e.len * f;
                for (Foe foe : touching(w, front, 3, 3, false)) {
                    if (e.hits.contains(foe.id)) continue;
                    e.hits.add(foe.id);
                    w.hitOne(foe.id, e.m, fx, E(st("root", 2.2f, 0, 0, "vine")));
                }
                e.front = front;
                if (f >= 1 && tick(e, dt)) w.hit(Math.min(e.x0, front), Math.max(e.x0, front), e.mt, fx, NONE);
                break;
            }
            case "cloud": {
                List<Foe> l = w.foes(e.x, 60);
                if (l != null && !l.isEmpty()) e.x += sign(l.get(0).x - e.x) * Math.min(8 * dt, Math.abs(l.get(0).x - e.x));
                if (tick(e, dt)) w.hit(e.x - e.r, e.x + e.r, e.m, fx, E(st("poison", 2, 5, 0.04f)));
                break;
            }
            case "blizzard":
                if (tick(e, dt)) w.hit(e.x - e.r, e.x + e.r, e.m, fx, E(st("slow", 1, 0.5f)));
                if (rnd() < 0.7f) bit(fx, e.x + R(-e.r, e.r), 28, fx.dir * R(4, 10), -R(40, 60), 0.6f, rnd() < 0.5f ? WHITE : fx.c2);
                break;
            case "flare": {
                if (e.src != null && !e.src.done) e.x = e.src.x;
                if (e.first) {
                    e.first = false;
                    w.hit(e.x - e.r, e.x + e.r, fx.mult * 0.3f, fx, NONE);
                }
                if (tick(e, dt)) w.hit(e.x - e.r, e.x + e.r, e.m, fx, E(st("vuln", 1.1f, 0.3f), st("slow", 1.1f, 0.3f)));
                break;
            }
            case "geyser":
                if (e.ki < e.times.length && t >= e.times[e.ki]) {
                    e.ki += 1;
                    e.erupt = fx.t;
                    w.hit(e.x - 10, e.x + 10, e.m, fx, E(UP(120), st("burn", 2, 0, 0.04f)));
                    spray(fx, e.x, 4, 14, fx.c2, 25, 140, 0.8f);
                    w.shake(2);
                }
                if (rnd() < 0.25f) bit(fx, e.x + R(-e.r, e.r), 1, 0, R(8, 16), 0.4f, fx.c2);
                break;
            case "storm": {
                List<Foe> l = w.foes(e.x, 120);
                if (l != null && !l.isEmpty()) e.x += sign(l.get(0).x - e.x) * Math.min(30 * dt, Math.abs(l.get(0).x - e.x));
                if (t > 0.35f && tick(e, dt)) {
                    float bx = e.x + R(-6, 6);
                    w.hit(bx - 6, bx + 6, e.m, fx, E(st("stun", 0.25f)));
                    // [x, t, 굴곡 4개]
                    e.list.add(new float[] { bx, fx.t, R(-2, 2), R(-2, 2), R(-2, 2), R(-2, 2) });
                    if (e.list.size() > 4) e.list.remove(0);
                }
                break;
            }
            case "vortex":
                if (t < e.life - 0.2f) {
                    w.pull(e.x - 30, e.x + 30, e.x, 42, dt);
                    if (tick(e, dt)) w.hit(e.x - 10, e.x + 10, e.m, fx, NONE);
                    if (rnd() < 0.6f) {
                        float a = R(0, TAU);
                        bit(fx, e.x + cos(a) * 24, 4 + Math.abs(sin(a)) * 12, -cos(a) * 40, -sin(a) * 8, 0.5f, rnd() < 0.5f ? fx.c : fx.c2);
                    }
                } else if (!e.burst) {
                    e.burst = true;
                    blast(fx, w, e.x, 16, e.mb, E(PUSH(90, e.x)), "wind", 3);
                }
                break;
            case "ring":
                if (t > 0.3f && t < e.life - 0.25f) {
                    w.wall(e.x - e.r - 2, e.x - e.r + 2);
                    w.wall(e.x + e.r - 2, e.x + e.r + 2);
                    if (tick(e, dt)) w.hit(e.x - e.r, e.x + e.r, e.m, fx, E(st("burn", 1, 0, 0.04f)));
                }
                if (rnd() < 0.8f) {
                    int side = rnd() < 0.5f ? -1 : 1;
                    bit(fx, e.x + side * e.r + R(-1, 1), R(0, 10), R(-2, 2), R(15, 35), 0.4f, rnd() < 0.5f ? fx.c : fx.c2);
                }
                break;
            case "tornado": {
                float dx = fx.dir * e.sp * dt;
                float[] b = w.bounds();
                if (e.x + dx > b[0] + 4 && e.x + dx < b[1] - 4) {
                    e.x += dx;
                    w.move(e.x - 7, e.x + 7, dx);
                }
                if (tick(e, dt)) w.hit(e.x - 7, e.x + 7, e.m, fx, NONE);
                if (rnd() < 0.5f) bit(fx, e.x + R(-6, 6), R(2, 18), R(-30, 30), R(10, 30), 0.4f, 0xff9be15d, 1, 0);
                break;
            }
            case "stance": {
                e.x = fx.ox;
                List<Foe> l = w.foes(e.x, e.r);
                if (l != null) {
                    for (Foe f : l) {
                        if (Math.abs(f.x - e.x) > e.r) continue;
                        Float last = e.cool.get(f.id);
                        if (last != null && fx.t - last < 0.6f) continue;
                        e.cool.put(f.id, fx.t);
                        w.hitOne(f.id, e.m, fx, E(PUSH(110, e.x), st("stun", 0.3f)));
                        // [x, y, t, 쏜 쪽]
                        e.list.add(new float[] { f.x, bodyY(f), fx.t, sgnOr(f.x - e.x, fx.dir) });
                        if (e.list.size() > 6) e.list.remove(0);
                    }
                }
                break;
            }
            case "bones": {
                Foe f = e.id != NO ? w.foe(e.id) : null;
                if (f != null) { e.x = f.x; e.y = f.y; }
                e.ang += dt * 9;
                if (tick(e, dt)) w.hit(e.x - 12, e.x + 12, e.m, fx, NONE);
                break;
            }
            default:
                break;
        }
        return t < e.life;
    }

    private static void drawZone(Ent e, Fx fx, Painter g) {
        final int c = fx.c, c2 = fx.c2;
        final float t = e.age;
        final float a = t < 0.2f ? t / 0.2f : t > e.life - 0.3f ? fade((t - (e.life - 0.3f)) / 0.3f) : 1;
        switch (e.mode) {
            case "burn":
                g.px(e.x - e.r, 0, e.r * 2, 1, c, 0.6f * a);
                for (int k = 0; k < 5; k++) {
                    float fx0 = e.x - e.r + ((k * 7 + floor(t * 10)) % (e.r * 2));
                    g.px(fx0, 1, 1, 2 + (k % 2), k % 2 != 0 ? c2 : c, 0.8f * a);
                }
                g.glow(e.x, 2, e.r + 4, c, 0.45f * a);
                break;
            case "wall": {
                float rise = clamp(t / 0.25f, 0, 1);
                float crumble = t > e.life - 0.3f ? fade((t - (e.life - 0.3f)) / 0.3f) : 1;
                int h = Math.round(16 * rise * crumble);
                for (int j = 0; j < h; j++) {
                    int off = (j >> 1) % 2;
                    g.px(e.x - 3, j, 7, 1, j % 2 != 0 ? 0xff8a7a64 : 0xffa8967a, 1);
                    g.px(e.x - 3 + off * 3, j, 1, 1, 0xff5a4e40, 1);
                }
                if (h > 2) {
                    g.px(e.x - 3, h, 7, 1, 0xffc8b89a, 1);
                    for (int sx : new int[] { -4, 4 }) for (int j = 2; j < h; j += 4) g.px(e.x + sx, j, 1, 1, 0xffe8f6ff, 0.9f);
                }
                g.glow(e.x, h / 2f, 10, c2, 0.3f * a);
                break;
            }
            case "dome": {
                float x = e.x;
                g.ring(x, 0, e.r, 15, c, 0.75f * a, 0, PI);
                g.ring(x, 0, e.r - 1, 14, c2, 0.35f * a, 0, PI);
                for (int yy = 0; yy < 14; yy += 2) {
                    float q = yy / 15f;
                    float hw = e.r * (float) Math.sqrt(1 - q * q);
                    g.px(x - hw, yy, hw * 2, 1, c, 0.08f * a);
                }
                for (int k = 0; k < 5; k++) {
                    float ang = 0.35f + k * 0.6f + t;
                    g.px(x + cos(ang) * (e.r - 4), Math.abs(sin(ang)) * 11, 1, 3, c2, 0.5f * a);
                    g.px(x + cos(ang) * (e.r - 4) - 1, Math.abs(sin(ang)) * 11 + 1, 3, 1, c2, 0.5f * a);
                }
                g.glow(x, 8, 24, c, 0.4f * a);
                break;
            }
            case "vines": {
                float front = Float.isNaN(e.front) ? e.x0 : e.front;
                float lo = Math.min(e.x0, front);
                float hi = Math.max(e.x0, front);
                for (float xx = lo; xx <= hi; xx += 1) {
                    float vy = 1 + sin(xx * 0.7f + t * 4) * 1.2f;
                    g.px(xx, vy, 1, 1, c, a);
                    int rx = Math.round(xx);
                    if (rx % 5 == 0) { g.px(xx, vy + 1, 1, 2, c2, a); g.px(xx + 1, vy + 2, 1, 1, 0xff7ad65d, a); }
                    if (rx % 7 == 3) g.px(xx, 0, 1, 4 + Math.round(sin(t * 6 + xx) * 1.5f), 0xff2e8b57, a);
                }
                g.glow(front, 3, 8, c, 0.6f * a);
                g.glow((lo + hi) / 2, 2, 14, c, 0.25f * a);
                break;
            }
            case "cloud": {
                for (int k = 0; k < 6; k++) {
                    float dx = (k - 2.5f) * 5 + sin(t * 2 + k) * 2;
                    float yy = 4 + sin(t * 3 + k * 1.3f) * 1.5f + (k % 2) * 2;
                    g.disc(e.x + dx, yy, 3.5f + (k % 3), c, 0.32f * a);
                    g.disc(e.x + dx, yy + 1, 1.5f, c2, 0.2f * a);
                }
                for (int k = 0; k < 3; k++) g.px(e.x + ((k * 9 + t * 20) % 24) - 12, 1 + ((t * 10 + k * 3) % 8), 1, 1, 0xffe0ffb0, 0.8f * a);
                g.glow(e.x, 4, 18, c, 0.35f * a);
                break;
            }
            case "blizzard": {
                for (int k = 0; k < 7; k++) g.disc(e.x + (k - 3) * 5, 28 + sin(t * 2 + k) * 1.5f, 3.5f + (k % 2), 0xff6a7890, 0.75f * a);
                for (int k = 0; k < 7; k++) g.disc(e.x + (k - 3) * 5 + 1, 29.5f, 2.5f, 0xff9aa8c0, 0.6f * a);
                for (int k = 0; k < 10; k++) {
                    float sx = e.x - e.r + ((k * 11 + t * 30) % (e.r * 2));
                    float sy = 26 - ((t * 60 + k * 13) % 26);
                    g.line(sx, sy, sx - fx.dir, sy + 2, k % 2 != 0 ? WHITE : c2, 0.9f * a);
                }
                g.px(e.x - e.r, 0, e.r * 2, 1, 0xffeaf6ff, 0.6f * a);
                g.glow(e.x, 14, 20, c2, 0.3f * a);
                break;
            }
            case "flare": {
                float fy = e.src != null ? e.src.y : 26;
                for (int yy = 0; yy < fy; yy += 2) {
                    float hw = (e.r * yy) / fy;
                    g.px(e.x - (e.r - hw), fy - yy - 1, (e.r - hw) * 2, 1, c, 0.06f * a);
                }
                g.px(e.x - e.r, 0, e.r * 2, 1, c, 0.5f * a);
                g.glow(e.x, 2, e.r + 4, c, 0.4f * a);
                break;
            }
            case "geyser": {
                g.ring(e.x, 0.5f, e.r, 2, c, 0.9f * a);
                g.px(e.x - e.r + 1, 0, e.r * 2 - 2, 1, c2, 0.85f * a);
                for (int k = 0; k < 3; k++) g.disc(e.x - 8 + k * 8 + sin(t * 5 + k) * 2, 1, 1 + ((t * 3 + k) % 1), c2, 0.8f * a);
                if (e.erupt != 0 && fx.t - e.erupt < 0.5f) {
                    float u = (fx.t - e.erupt) / 0.5f;
                    float h = 22 * sin(Math.min(1, u * 2) * (PI / 2)) * fade(u - 0.5f);
                    g.px(e.x - 3, 0, 7, h, c, 0.95f);
                    g.px(e.x - 1, 0, 3, h + 2, c2, 1);
                    g.glow(e.x, h / 2, 14, c, 0.8f * fade(u));
                }
                g.glow(e.x, 2, e.r + 4, c, 0.45f * a);
                break;
            }
            case "storm": {
                for (int k = 0; k < 5; k++) g.disc(e.x + (k - 2) * 5, 31 + sin(t * 3 + k) * 1.2f, 4 - Math.abs(k - 2) * 0.5f, 0xff4a4f66, 0.85f * a);
                for (int k = 0; k < 4; k++) g.disc(e.x + (k - 1.5f) * 5, 29, 2.5f, 0xff6a7090, 0.7f * a);
                for (float[] b : e.list) {
                    float u = (fx.t - b[1]) / 0.25f;
                    if (u > 1) continue;
                    float px0 = e.x;
                    float py0 = 28;
                    for (int k = 1; k <= 4; k++) {
                        float nx = k == 4 ? b[0] : lerp(e.x, b[0], k / 4f) + b[1 + k];
                        float ny = 28 - 7 * k;
                        g.line(px0, py0, nx, ny, WHITE, fade(u));
                        g.line(px0 + 1, py0, nx + 1, ny, c, fade(u) * 0.8f);
                        px0 = nx;
                        py0 = ny;
                    }
                    g.glow(b[0], 2, 12, c, 0.8f * fade(u));
                }
                g.glow(e.x, 30, 14, c, 0.2f * a);
                break;
            }
            case "vortex": {
                for (int arm = 0; arm < 3; arm++) {
                    for (int k = 0; k < 14; k++) {
                        float ang = t * 8 + arm * (TAU / 3) + k * 0.35f;
                        float r = 3 + k * 1.8f;
                        g.px(e.x + cos(ang) * r, 8 + sin(ang) * r * 0.35f, k < 4 ? 2 : 1, 1, k % 3 != 0 ? c : c2, a * (1 - k / 16f));
                    }
                }
                g.disc(e.x, 8, 2, 0xff1a1a2e, 0.8f * a);
                g.glow(e.x, 8, 20, c, 0.5f * a);
                break;
            }
            case "ring": {
                float rise = clamp((t - 0.05f) / 0.3f, 0, 1);
                for (int side = -1; side <= 1; side += 2) {
                    float wx = e.x + side * e.r;
                    float h = Math.round(14 * rise * a + sin(t * 20 + side) * 1.5f);
                    g.px(wx - 1, 0, 3, h, c, 0.9f);
                    g.px(wx, 0, 1, h + 2, c2, 1);
                    g.glow(wx, h / 2, 9, c, 0.6f * a);
                }
                g.ring(e.x, 0.5f, e.r, 2.5f, c, 0.8f * a, 0, PI);
                g.px(e.x - e.r, 0, e.r * 2, 1, c, 0.5f * a);
                g.glow(e.x, 3, e.r, c, 0.3f * a);
                break;
            }
            case "tornado": {
                for (int k = 0; k < 9; k++) {
                    float yy = k * 2.2f;
                    float r = 2 + k * 0.9f;
                    float ang = t * 14 + k * 0.7f;
                    g.ring(e.x + sin(t * 6 + k * 0.4f) * 1.2f, yy + 1, r, 1, k % 2 != 0 ? c : c2, 0.55f * a, ang, ang + 4);
                }
                g.glow(e.x, 9, 14, c, 0.45f * a);
                break;
            }
            case "stance": {
                float x = e.x;
                for (int k = 0; k < 12; k++) {
                    float ang = (k / 12f) * TAU + t * 1.5f;
                    g.px(x + cos(ang) * e.r, 9 + sin(ang) * 4, 1, 1, k % 3 != 0 ? c : c2, 0.6f * a);
                }
                for (float[] s : e.list) {
                    float u = (fx.t - s[2]) / 0.2f;
                    if (u > 1) continue;
                    g.line(x + s[3] * 6, fx.hand, s[0], s[1], c2, fade(u));
                    g.glow(s[0], s[1], 6, c, 0.8f * fade(u));
                    g.glow(x + s[3] * 7, fx.hand, 4, 0xfffff3a8, 0.9f * fade(u));
                }
                g.glow(x, 9, 10, c, 0.25f * a);
                break;
            }
            case "netv": {
                float u = clamp(t / 0.2f, 0, 1);
                float r = e.r * u;
                for (int k = -3; k <= 3; k++) {
                    g.line(e.x + (k * r) / 3 - 3, 0, e.x + (k * r) / 3 + 3, 7, 0xffd8c48a, 0.7f * a);
                    g.line(e.x + (k * r) / 3 + 3, 0, e.x + (k * r) / 3 - 3, 7, 0xffd8c48a, 0.7f * a);
                }
                g.ring(e.x, 0, r, 8, 0xffb8a46a, 0.8f * a, 0, PI);
                g.glow(e.x, 3, 10, c, 0.25f * a);
                break;
            }
            case "heat": {
                float x = fx.ox + fx.dir * 7;
                g.glow(x, fx.hand, 6 + sin(t * 12) * 1.5f, c, 0.7f * a);
                if (floor(t * 12) % 3 == 0) g.px(x + R(-1, 1), fx.hand + R(1, 4), 1, 1, c2, 0.9f * a);
                break;
            }
            case "bones": {
                for (int k = 0; k < 8; k++) {
                    float ang = e.ang + (k * TAU) / 8;
                    float bx = e.x + cos(ang) * 10;
                    float by = e.y + 7 + sin(ang) * 4 + sin(t * 5 + k) * 2;
                    g.line(bx - 1, by, bx + 1, by + (k % 2 != 0 ? 1 : -1), 0xffe8e0d0, a);
                    g.px(bx, by, 1, 1, WHITE, a);
                }
                g.glow(e.x, e.y + 7, 14, c, 0.35f * a);
                break;
            }
            default:
                break;
        }
    }

    /* ── pet: 소환수 ── */

    private static boolean stepPet(Ent e, Fx fx, float dt, World w) {
        final float t = e.age;
        e.cd -= dt;
        switch (e.mode) {
            case "guard": {
                Foe ahead = null;
                List<Foe> l = w.foes(e.x, 9);
                if (l != null) for (Foe f : l) if ((f.x - e.x) * e.face > -2 && Math.abs(f.x - e.x) < 9) { ahead = f; break; }
                if (ahead != null && e.cd <= 0) {
                    e.cd = 0.45f;
                    e.act = fx.t;
                    w.hit(Math.min(e.x, e.x + e.face * 11), Math.max(e.x, e.x + e.face * 11), e.m, fx, E(PUSH(45, e.x)));
                } else if (ahead == null && t > 0.25f) {
                    e.x += e.face * 22 * dt;
                }
                break;
            }
            case "wolf": {
                if (e.jump > 0) {
                    e.jump -= dt;
                    e.x += e.vx * dt;
                    e.y = Math.max(0, 9 * hump(1 - e.jump / 0.25f));
                    if (e.jump <= 0) {
                        e.y = 0;
                        if (e.id != NO && w.foe(e.id) != null) {
                            w.hitOne(e.id, e.m, fx, E(st("bleed", 2, 0, 0.03f)));
                            e.bite = fx.t;
                            spray(fx, e.x + e.face * 3, 5, 4, 0xffff4d6d, 20, 30, 0.3f);
                        }
                    }
                    break;
                }
                List<Foe> l = w.foes(e.x, 120);
                Foe f = l != null && !l.isEmpty() ? l.get(0) : null;
                if (f == null) { e.x += e.face * 30 * dt; break; }
                e.face = sgnOr(f.x - e.x, e.face);
                float dist = Math.abs(f.x - e.x);
                if (dist < 12 && e.cd <= 0) {
                    e.cd = 0.6f;
                    e.jump = 0.25f;
                    e.id = f.id;
                    e.vx = (f.x - e.face * 3 - e.x) / 0.25f;
                } else if (dist >= 6) {
                    e.x += e.face * 70 * dt;
                }
                break;
            }
            case "hawk": {
                float nd = e.ki < e.dives.length ? e.dives[e.ki] : 99;
                if (t >= nd - 0.18f && t < nd + 0.25f) {
                    if (!e.tgtOn) {
                        List<Foe> l = w.foes(e.x, 160);
                        e.tgtOn = true;
                        if (l != null && !l.isEmpty()) { e.tgtId = l.get(0).id; e.tgtX = l.get(0).x; e.tgtY = bodyY(l.get(0)); }
                        else { e.tgtId = NO; e.tgtX = e.cx; e.tgtY = 4; }
                        e.sx = e.x;
                        e.sy = e.y;
                    }
                    Foe f = e.tgtId != NO ? w.foe(e.tgtId) : null;
                    if (f != null) { e.tgtX = f.x; e.tgtY = bodyY(f); }
                    if (t < nd) {
                        float u = (t - (nd - 0.18f)) / 0.18f;
                        e.x = lerp(e.sx, e.tgtX, u);
                        e.y = lerp(e.sy, e.tgtY + 2, u * u);
                        e.diving = true;
                    } else {
                        if (!e.struck) {
                            e.struck = true;
                            if (e.tgtId != NO) w.hitOne(e.tgtId, e.m, fx, E(st("stun", 0.3f)));
                            else w.hit(e.tgtX - 4, e.tgtX + 4, e.m, fx, NONE);
                            spray(fx, e.x, e.y, 5, 0xffe0c08a, 25, 30, 0.4f, 60);
                        }
                        float u = (t - nd) / 0.25f;
                        e.y = lerp(e.tgtY + 2, 30, u);
                        e.diving = false;
                    }
                    if (t >= nd + 0.24f) { e.ki += 1; e.tgtOn = false; e.struck = false; }
                } else {
                    float cx = e.tgtOn ? e.tgtX : e.cx;
                    e.x += (cx + cos(t * 3) * 14 - e.x) * Math.min(1, dt * 3);
                    e.y += (30 + sin(t * 4) * 2 - e.y) * Math.min(1, dt * 3);
                    e.face = sin(t * 3) < 0 ? 1 : -1;
                }
                if (t > e.life - 0.4f) { e.y += 50 * dt; e.x += fx.dir * 40 * dt; }
                break;
            }
            case "fox": {
                e.ang += dt * 2.2f;
                e.x = fx.ox + cos(e.ang) * 12;
                e.y = 13 + sin(e.ang * 2) * 3;
                e.face = -sin(e.ang) >= 0 ? 1 : -1;
                if (e.cd <= 0 && t > 0.3f) {
                    List<Foe> l = w.foes(e.x, 75);
                    if (l != null && !l.isEmpty()) {
                        e.cd = 0.5f;
                        Foe f = l.get(0);
                        Ent s = shot(fx, "home", 0);
                        s.x = e.x; s.y = e.y + 2; s.vx = sign(f.x - e.x) * 60; s.vy = 40; s.sp = 120; s.turn = 9; s.delay = 0; s.id = f.id;
                        s.life = 1.5f; s.look = "spiritbolt"; s.hm = "first"; s.m = e.m; s.r = 3;
                    }
                }
                break;
            }
            case "turret": {
                // 떨어져서 착지
                if (e.y > 0) {
                    e.vy -= 300 * dt;
                    e.y = Math.max(0, e.y + e.vy * dt);
                    if (e.y == 0) spray(fx, e.x, 1, 5, 0xffb8a68a, 20, 20, 0.3f);
                    break;
                }
                List<Foe> l = w.foes(e.x, 75);
                boolean any = l != null && !l.isEmpty();
                if (any) e.face = sgnOr(l.get(0).x - e.x, e.face);
                if (e.cd <= 0 && any && t < e.life - 0.2f) {
                    e.cd = 0.45f;
                    e.fire = fx.t;
                    float[] v = aimAt(e.x + e.face * 5, 4, l.get(0), 260, e.x + e.face * 30, e.face);
                    Ent s = shot(fx, "line", 0);
                    s.x = e.x + e.face * 5; s.y = 4; s.vx = v[0]; s.vy = v[1]; s.life = 0.45f; s.look = "bullet"; s.hm = "first"; s.m = e.m;
                }
                break;
            }
            case "coil": {
                if (e.cd <= 0 && t > 0.3f && t < e.life - 0.2f) {
                    e.cd = 0.6f;
                    e.zapT = fx.t;
                    e.arcs = new ArrayList<>();
                    List<Foe> l = w.foes(e.x, 40);
                    if (l != null) {
                        for (Foe f : first(l, 3)) {
                            if (Math.abs(f.x - e.x) > 40) continue;
                            w.hitOne(f.id, e.m, fx, E(st("stun", 0.2f)));
                            // [x, y, 굴곡 3개]
                            e.arcs.add(new float[] { f.x, bodyY(f), R(-3, 3), R(-3, 3), R(-3, 3) });
                        }
                    }
                }
                break;
            }
            case "mech": {
                if (!e.landed) {
                    e.y = Math.max(0, e.y - 200 * dt);
                    if (e.y <= 0) {
                        e.landed = true;
                        e.landT = fx.t;
                        blast(fx, w, e.x, 14, e.mi, E(UP(100)), "smoke", 5);
                    }
                    break;
                }
                if (t > e.life - 0.45f) { e.y += 80 * dt; break; }
                List<Foe> l = w.foes(e.x, 90);
                Foe f = l != null && !l.isEmpty() ? l.get(0) : null;
                if (f != null) {
                    e.face = sgnOr(f.x - e.x, e.face);
                    if (Math.abs(f.x - e.x) > 11) { e.x += e.face * 14 * dt; e.walk = true; } else e.walk = false;
                    if (Math.abs(f.x - e.x) <= 13 && e.cd <= 0 && fx.t - e.landT > 0.3f) {
                        e.cd = 0.7f;
                        e.punch = fx.t;
                        w.hit(Math.min(e.x, e.x + e.face * 14), Math.max(e.x, e.x + e.face * 14), e.m, fx, E(PUSH(80, e.x)));
                        w.shake(2);
                        spray(fx, e.x + e.face * 9, 9, 4, 0xffffe066, 30, 30, 0.3f);
                    }
                } else e.walk = false;
                break;
            }
            case "drone": {
                Foe f = e.id != NO ? w.foe(e.id) : null;
                if (f == null) {
                    List<Foe> l = w.foes(e.x, 120);
                    f = l != null && !l.isEmpty() ? l.get(0) : null;
                    e.id = f != null ? f.id : NO;
                }
                float gx = (f != null ? f.x : fx.tx) + e.off;
                e.x += (gx - e.x) * Math.min(1, dt * 4);
                e.y += (24 + sin(t * 5 + e.off) * 1.5f - e.y) * Math.min(1, dt * 4);
                if (t > e.life - 0.35f) e.y += 60 * dt;
                if (e.cd <= 0 && f != null && t > 0.35f && t < e.life - 0.35f && Math.abs(f.x - e.x) < 8) {
                    e.cd = 0.7f;
                    e.laser = fx.t;
                    e.lx = f.x;
                    w.hitOne(f.id, e.m, fx, NONE);
                }
                break;
            }
            case "phoenix": {
                e.x += e.face * 95 * dt;
                e.y = 16 + sin(t * 7) * 4;
                for (Foe f : touching(w, e.x, e.y, 6, false)) {
                    if (e.hits.contains(f.id)) continue;
                    e.hits.add(f.id);
                    w.hitOne(f.id, e.m, fx, E(st("burn", 3, 0, 0.05f)));
                    spray(fx, f.x, bodyY(f), 5, fx.c, 25, 40, 0.4f);
                }
                bit(fx, e.x - e.face * 5, e.y, R(-6, 6), -R(10, 30), 0.6f, rnd() < 0.5f ? fx.c : fx.c2, 1, 40);
                float[] b = w.bounds();
                if (e.x < b[0] - 20 || e.x > b[1] + 20) return false;
                break;
            }
            case "skel": {
                if (t < 0.45f) break;
                List<Foe> l = w.foes(e.x, 90);
                Foe f = l != null && !l.isEmpty() ? l.get(0) : null;
                if (f != null) {
                    e.face = sgnOr(f.x - e.x, e.face);
                    if (Math.abs(f.x - e.x) > 8) { e.x += e.face * 16 * dt; e.walk = true; } else e.walk = false;
                    if (Math.abs(f.x - e.x) <= 10 && e.cd <= 0) {
                        e.cd = 0.6f;
                        e.slash = fx.t;
                        w.hit(Math.min(e.x, e.x + e.face * 10), Math.max(e.x, e.x + e.face * 10), e.m, fx, NONE);
                    }
                } else e.walk = false;
                break;
            }
            case "snowman": {
                if (t < e.life - 0.1f) {
                    w.taunt(e.x);
                    w.wall(e.x - 3, e.x + 3);
                } else if (!e.blown) {
                    e.blown = true;
                    blast(fx, w, e.x, 16, e.m, E(st("freeze", 1.2f)), "frost", 3);
                    spray(fx, e.x, 6, 14, WHITE, 50, 70, 0.6f);
                }
                break;
            }
            case "clone": {
                while (e.ki < e.times.length && t >= e.times[e.ki]) {
                    List<Foe> l = w.foes(e.x, 90);
                    Foe f = l != null && !l.isEmpty() ? l.get(e.ki % l.size()) : null;
                    float[] v = aimAt(e.x + e.face * 6, e.y + 11, f, 190, fx.tx, e.face);
                    Ent s = shot(fx, "line", 0);
                    s.x = e.x + e.face * 6; s.y = e.y + 11; s.vx = v[0]; s.vy = v[1]; s.life = v[2] + 0.25f;
                    s.look = "shadowarrow"; s.hm = "first"; s.m = e.m;
                    e.ki += 1;
                    e.shotT = fx.t;
                }
                break;
            }
            default:
                break;
        }
        return t < e.life;
    }

    private static void drawPet(Ent e, Fx fx, Painter g) {
        final float t = e.age;
        final float a = t < 0.2f ? t / 0.2f : t > e.life - 0.25f ? fade((t - (e.life - 0.25f)) / 0.25f) : 1;
        final boolean flip = e.face < 0;
        final int c = fx.c, c2 = fx.c2;
        switch (e.mode) {
            case "guard": {
                boolean thrust = e.act > 0 && fx.t - e.act < 0.2f;
                g.sprite("guard", thrust ? "thrust" : floor(t * 8) % 2 != 0 ? "walk0" : "walk1", e.x, 0, flip, 0.9f * a);
                g.glow(e.x, 8, 10, c2, 0.35f * a);
                if (thrust) g.glow(e.x + e.face * 10, 8, 6, c, 0.8f);
                if (t < 0.3f) g.ring(e.x, 1, 3 + 12 * t, 1 + 3 * t, c, fade(t / 0.3f));
                break;
            }
            case "wolf": {
                String frame = e.jump > 0 ? "leap" : e.bite > 0 && fx.t - e.bite < 0.15f ? "bite" : floor(t * 12) % 2 != 0 ? "run0" : "run1";
                g.sprite("wolf", frame, e.x, e.y, flip, a);
                g.glow(e.x, e.y + 4, 8, c, 0.3f * a);
                break;
            }
            case "hawk":
                g.sprite("hawk", e.diving ? "dive" : floor(t * 10) % 2 != 0 ? "up" : "down", e.x, e.y, flip, a);
                g.glow(e.x, e.y + 3, 8, c, 0.4f * a);
                break;
            case "fox":
                g.sprite("fox", floor(t * 8) % 2 != 0 ? "f0" : "f1", e.x, e.y - 4, flip, 0.95f * a);
                g.glow(e.x, e.y, 11, c, 0.7f * a);
                if (rnd() < 0.5f) g.px(e.x - e.face * 6 + R(-1, 1), e.y + R(-2, 2), 1, 1, c2, 0.8f * a);
                break;
            case "turret": {
                boolean firing = e.fire > 0 && fx.t - e.fire < 0.08f;
                g.sprite("turret", firing ? "fire" : "idle", e.x, e.y, flip, a);
                if (firing) g.glow(e.x + e.face * 6, 4, 5, 0xfffff3a8, 0.9f);
                g.glow(e.x, 5, 6, c2, 0.3f * a);
                break;
            }
            case "coil": {
                g.sprite("coil", floor(t * 10) % 2 != 0 ? "c0" : "c1", e.x, 0, false, a);
                g.glow(e.x, 14, 6 + sin(t * 20) * 1.5f, c, 0.7f * a);
                if (e.zapT > 0 && fx.t - e.zapT < 0.18f && e.arcs != null) {
                    float u = fade((fx.t - e.zapT) / 0.18f);
                    for (float[] arc : e.arcs) {
                        float px0 = e.x;
                        float py0 = 14;
                        for (int k = 1; k <= 3; k++) {
                            float nx = lerp(e.x, arc[0], k / 3f) + (k < 3 ? arc[2 + (k - 1)] : 0);
                            float ny = lerp(14, arc[1], k / 3f) + (k < 3 ? arc[2 + ((k + 1) % 3)] : 0);
                            g.line(px0, py0, nx, ny, WHITE, u);
                            g.line(px0, py0 + 1, nx, ny + 1, c, u * 0.7f);
                            px0 = nx;
                            py0 = ny;
                        }
                        g.glow(arc[0], arc[1], 6, c, 0.8f * u);
                    }
                }
                break;
            }
            case "mech": {
                boolean punching = e.punch > 0 && fx.t - e.punch < 0.2f;
                g.sprite("mech", punching ? "punch" : e.walk && floor(t * 6) % 2 != 0 ? "walk" : "idle", e.x, e.y, flip, a);
                if (!e.landed || t > e.life - 0.45f) {
                    g.px(e.x - 3, e.y - 4, 2, 4, 0xffff9f43, 0.9f);
                    g.px(e.x + 1, e.y - 4, 2, 4, 0xffff9f43, 0.9f);
                    g.glow(e.x, e.y - 2, 9, 0xffff9f43, 0.8f);
                }
                g.glow(e.x + e.face * 2, e.y + 15, 5, c2, 0.6f * a);
                break;
            }
            case "drone": {
                g.sprite("drone", floor(t * 16) % 2 != 0 ? "d0" : "d1", e.x, e.y, flip, a);
                g.glow(e.x, e.y + 1, 5, c, 0.4f * a);
                if (e.laser > 0 && fx.t - e.laser < 0.15f) {
                    float u = fade((fx.t - e.laser) / 0.15f);
                    g.px(e.lx, 0, 1, e.y, c2, u);
                    g.glow(e.lx, 1, 6, c2, 0.9f * u);
                    g.glow(e.x, e.y, 4, c2, 0.9f * u);
                }
                break;
            }
            case "phoenix":
                g.sprite("phoenix", floor(t * 9) % 2 != 0 ? "up" : "down", e.x, e.y - 4, flip, a);
                g.glow(e.x, e.y, 16, c, 0.8f * a);
                g.glow(e.x - e.face * 6, e.y, 10, c2, 0.5f * a);
                break;
            case "skel": {
                float rise = clamp(t / 0.45f, 0, 1);
                boolean slashing = e.slash > 0 && fx.t - e.slash < 0.2f;
                g.sprite("skel", slashing ? "slash" : e.walk && floor(t * 6) % 2 != 0 ? "walk0" : "walk1", e.x, -14 * (1 - rise), flip, a);
                if (rise < 1) { g.px(e.x - 5, 0, 10, 1, 0xff5a4a3a, 0.9f); g.glow(e.x, 1, 8, c2, 0.6f); }
                g.glow(e.x + e.face, 12 - 14 * (1 - rise), 3, c2, 0.8f * a);
                break;
            }
            case "snowman": {
                float wob = sin(t * 9) * (t > e.life - 0.6f ? 1 : 0);
                g.sprite("snowman", "idle", e.x + wob, 0, flip, a);
                g.glow(e.x, 7, 12, c, 0.35f * a);
                if (t < 0.25f) spray(fx, e.x, 4, 2, WHITE, 20, 30, 0.4f);
                break;
            }
            case "clone": {
                boolean shooting = e.shotT > 0 && fx.t - e.shotT < 0.15f;
                String pose = shooting ? "atk1" : "idle0";
                // 보랏빛 테두리 + 비치는 용사 모습 + 그림자 색 덧칠: 얼굴 · 무기가 보이는 분신
                g.hero(e.x - 1, e.y, flip, c2, 0.3f * a, pose);
                g.hero(e.x + 1, e.y, flip, c2, 0.3f * a, pose);
                g.hero(e.x, e.y + 1, flip, c2, 0.3f * a, pose);
                g.hero(e.x, e.y, flip, ORIGINAL, 0.75f * a, pose);
                g.hero(e.x, e.y, flip, 0xff3a2470, 0.5f * a, pose);
                g.glow(e.x, e.y + 10, 6, c, 0.2f * a);
                if (t < 0.25f) for (int k = 0; k < 3; k++) g.px(e.x + R(-6, 6), e.y + R(0, 20), 1, 1, c, 0.8f);
                break;
            }
            default:
                break;
        }
    }

    /* ── beam: 광선 ── */

    private static boolean stepBeam(Ent e, Fx fx, float dt, World w) {
        final float t = e.age;
        final int d = fx.dir;
        switch (e.mode) {
            case "sight":
                break;
            case "sweep": {
                float u = clamp(t / 0.8f, 0, 1);
                float nx = fx.ox + d * lerp(8, fx.reach, u);
                float lo = Math.min(e.ex, nx);
                float hi = Math.max(e.ex, nx);
                List<Foe> l = w.foes((lo + hi) / 2, (hi - lo) / 2 + 8);
                if (l != null) {
                    for (Foe f : l) {
                        if (e.hits.contains(f.id) || f.x < lo - 4 || f.x > hi + 4) continue;
                        e.hits.add(f.id);
                        w.hitOne(f.id, e.m, fx, E(st("burn", 2, 0, 0.05f)));
                    }
                }
                e.ex = nx;
                if (u < 1) bit(fx, nx, 0, R(-10, 10), R(10, 30), 0.35f, rnd() < 0.5f ? fx.c : 0xffffe066, 1, 120);
                break;
            }
            case "flame": {
                e.acc += dt;
                if (e.acc >= 0.25f && t < e.life - 0.05f) {
                    e.acc -= 0.25f;
                    w.hit(Math.min(fx.ox, fx.ox + d * 32), Math.max(fx.ox, fx.ox + d * 32), e.m, fx, E(st("burn", 2, 0, 0.03f)));
                }
                for (int k = 0; k < 3; k++) {
                    float sp = R(70, 110);
                    float ang = R(-0.25f, 0.25f);
                    bit(fx, fx.ox + d * 7, fx.hand, d * cos(ang) * sp, sin(ang) * sp, R(0.22f, 0.32f), rnd() < 0.5f ? fx.c : fx.c2, rnd() < 0.3f ? 2 : 1, -20);
                }
                break;
            }
            case "vent":
                if (e.hit == 0) {
                    e.hit = 1;
                    w.hit(Math.min(fx.ox, fx.ox + d * e.len), Math.max(fx.ox, fx.ox + d * e.len), e.m, fx, E(st("burn", 2, 0, 0.04f), PUSH(40, fx.ox)));
                    for (int k = 0; k < 14; k++) bit(fx, fx.ox + d * 7, fx.hand, d * R(60, 140), R(-30, 30), R(0.2f, 0.35f), rnd() < 0.5f ? fx.c : fx.c2, 1, 0);
                }
                break;
            case "rail":
                if (!e.fired && t >= 0.45f) {
                    e.fired = true;
                    e.x0 = fx.ox + d * 7;
                    e.x1 = d > 0 ? w.bounds()[1] + 10 : w.bounds()[0] - 10;
                    w.hit(Math.min(e.x0, e.x1), Math.max(e.x0, e.x1), e.m * 0.5f, fx, NONE);
                    w.shake(4);
                }
                if (e.fired && !e.blown && t >= 0.95f) {
                    e.blown = true;
                    w.hit(Math.min(e.x0, e.x1), Math.max(e.x0, e.x1), e.m * 0.5f, fx, E(UP(60)));
                    w.shake(3);
                    for (float xx = e.x0; (xx - e.x1) * d < 0; xx += d * 12) boom(fx, "plasma", xx + R(-2, 2), fx.hand + R(-2, 2), 7, 0.35f);
                }
                if (!e.fired) {
                    float a = R(0, TAU);
                    bit(fx, fx.ox + d * 8 + cos(a) * 10, fx.hand + sin(a) * 8, -cos(a) * 40, -sin(a) * 30, 0.25f, fx.c2);
                }
                break;
            case "drain": {
                e.acc += dt;
                e.pts = new ArrayList<>();
                for (int id : e.ids) {
                    Foe f = w.foe(id);
                    if (f != null) e.pts.add(new float[] { f.x, bodyY(f) });
                }
                if (e.acc >= 0.25f) {
                    e.acc -= 0.25f;
                    for (int id : e.ids) if (w.foe(id) != null) { w.hitOne(id, e.m, fx, NONE); w.heal(0.005f); }
                }
                for (float[] p : e.pts) if (rnd() < 0.5f) bit(fx, p[0], p[1], (fx.ox - p[0]) * 1.8f, (fx.hand - p[1]) * 1.8f, 0.5f, fx.c, 1, 0);
                break;
            }
            case "prism":
                if (!e.done2) {
                    e.done2 = true;
                    for (Seg s : e.segs) {
                        if (s.id != NO) w.hitOne(s.id, e.m, fx, NONE);
                        else w.hit(s.x1 - 4, s.x1 + 4, e.m * 0.5f, fx, NONE);
                    }
                }
                break;
            case "zap": {
                final float gap = 0.07f;
                while (e.n < 5 && t >= e.n * gap) {
                    // 마디: [x, y, t, 굴곡 3개]
                    float[] from = e.list.isEmpty() ? new float[] { e.px, e.py } : e.list.get(e.list.size() - 1);
                    Foe next = null;
                    List<Foe> l = w.foes(from[0], e.n == 0 ? fx.reach + 6 : 36);
                    if (l != null) for (Foe f : l) if (!e.hits.contains(f.id)) { next = f; break; }
                    float nx;
                    float ny;
                    if (next != null) {
                        e.hits.add(next.id);
                        w.hitOne(next.id, e.m * (1 - 0.1f * e.n), fx, E(st("stun", 0.2f)));
                        nx = next.x;
                        ny = bodyY(next);
                    } else if (fx.boss && !e.list.isEmpty()) {
                        float[] b = e.list.get(0);
                        nx = b[0] + R(-4, 4);
                        ny = b[1] + R(-5, 5);
                        if (e.n < 3) w.hit(b[0] - 4, b[0] + 4, e.m * 0.5f, fx, NONE);
                    } else break;
                    e.list.add(new float[] { nx, ny, fx.t, R(-3, 3), R(-3, 3), R(-3, 3) });
                    e.n += 1;
                }
                if (e.n == 0 && t > 0.05f) e.n = 5;
                break;
            }
            default:
                break;
        }
        return t < e.life;
    }

    private static void drawBeam(Ent e, Fx fx, Painter g) {
        final float t = e.age;
        final int d = fx.dir;
        final int c = fx.c, c2 = fx.c2;
        final float hx = fx.ox + d * 7;
        switch (e.mode) {
            case "sight": {
                float flick = floor(t * 30) % 2 != 0 ? 0.9f : 0.5f;
                g.line(hx, fx.hand, hx + d * fx.reach, fx.hand, c2, 0.45f * flick);
                g.glow(hx + d * fx.reach, fx.hand, 4, c2, 0.6f * flick);
                g.glow(hx, fx.hand, 4, c2, 0.5f);
                break;
            }
            case "sweep": {
                float ex = e.ex;
                float a = t > 0.8f ? fade((t - 0.8f) / 0.15f) : 1;
                g.line(fx.ox + d * 2, 17, ex, 0, c, a);
                g.line(fx.ox + d * 2, 16, ex, 0, c2, a * 0.7f);
                g.px(Math.min(fx.ox + d * 8, ex), 0, Math.abs(ex - fx.ox - d * 8), 1, 0xffff9f43, 0.5f * a);
                g.glow(ex, 1, 9, c, 0.9f * a);
                g.glow(fx.ox + d * 2, 17, 4, c, 0.9f * a);
                break;
            }
            case "flame": {
                float a = t > e.life - 0.2f ? fade((t - (e.life - 0.2f)) / 0.2f) : 1;
                for (int k = 0; k < 6; k++) g.glow(hx + d * (4 + k * 5), fx.hand + R(-1, 1), 5 + k, k % 2 != 0 ? c2 : c, 0.35f * a);
                break;
            }
            case "vent": {
                float u = t / e.life;
                for (int k = 0; k < 5; k++) g.glow(hx + d * (k * e.len) / 5, fx.hand, 5 + k * 1.5f, k % 2 != 0 ? c2 : c, 0.6f * fade(u));
                break;
            }
            case "rail": {
                if (!e.fired) {
                    float u = t / 0.45f;
                    g.glow(hx, fx.hand, 4 + 8 * u, c2, 0.5f + 0.4f * u);
                    g.ring(hx, fx.hand, 10 * (1 - u) + 2, 8 * (1 - u) + 2, c, 0.6f);
                } else if (t < 0.75f) {
                    float u = (t - 0.45f) / 0.3f;
                    float a = fade(u);
                    for (int dy = -2; dy <= 2; dy++) g.line(e.x0, fx.hand + dy, e.x1, fx.hand + dy, Math.abs(dy) < 1 ? WHITE : c, a * (Math.abs(dy) > 1 ? 0.4f : 0.95f));
                    for (float xx = e.x0; (xx - e.x1) * d < 0; xx += d * 16) g.glow(xx, fx.hand, 8, c, 0.5f * a);
                } else if (!e.blown || t < 1.0f) {
                    g.line(e.x0, fx.hand, e.x1, fx.hand, c, 0.3f);
                }
                break;
            }
            case "drain": {
                if (e.pts != null) {
                    for (float[] p : e.pts) {
                        final int n = 10;
                        for (int k = 0; k <= n; k++) {
                            float u = k / (float) n;
                            float xx = lerp(hx, p[0], u);
                            float yy = lerp(fx.hand, p[1], u) + sin(u * 9 + t * 14) * 1.5f;
                            g.px(xx, yy, 1, 1, k % 2 != 0 ? c : c2, 0.85f);
                        }
                        g.glow(p[0], p[1], 7, c, 0.6f);
                    }
                }
                g.glow(hx, fx.hand, 7, c2, 0.7f);
                break;
            }
            case "prism": {
                float a = fade(t / e.life);
                g.disc(e.x, e.y, 2.5f * a + 1, WHITE, a);
                for (Seg s : e.segs) {
                    g.line(e.x, e.y, s.x1, s.y1, s.c, a);
                    g.line(e.x, e.y + 1, s.x1, s.y1 + 1, WHITE, a * 0.5f);
                    g.glow(s.x1, s.y1, 6, s.c, 0.8f * a);
                }
                g.glow(e.x, e.y, 12, c, 0.9f * a);
                break;
            }
            case "zap": {
                float prevX = hx;
                float prevY = fx.hand;
                float flip = floor(fx.t * 30) % 2 != 0 ? 1 : -1;
                for (float[] n : e.list) {
                    float u = (fx.t - n[2]) / 0.35f;
                    if (u <= 1) {
                        float ax = prevX;
                        float ay = prevY;
                        for (int k = 1; k <= 4; k++) {
                            float bx = k == 4 ? n[0] : lerp(prevX, n[0], k / 4f);
                            float by = k == 4 ? n[1] : lerp(prevY, n[1], k / 4f) + n[3 + (k - 1)] * flip;
                            g.line(ax, ay + 1, bx, by + 1, c, fade(u) * 0.7f);
                            g.line(ax, ay, bx, by, WHITE, fade(u));
                            ax = bx;
                            ay = by;
                        }
                        g.glow(n[0], n[1], 8, c, 0.8f * fade(u));
                    }
                    prevX = n[0];
                    prevY = n[1];
                }
                g.glow(hx, fx.hand, 6, c, 0.6f * fade(t / e.life));
                break;
            }
            default:
                break;
        }
    }

    /* ── wave: 퍼지는 파동 ── */

    private static final float[] BELL_AT = { 0.3f, 0.75f, 1.2f };

    private static boolean stepWave(Ent e, Fx fx, float dt, World w) {
        final float t = e.age;
        switch (e.mode) {
            case "gather":
                if (t < 0.4f) w.pull(e.x - e.r, e.x + e.r, e.x, 120, dt);
                if (e.hit == 0 && t >= 0.4f) {
                    e.hit = 1;
                    w.hit(e.x - 24, e.x + 24, fx.mult, fx, E(st("stun", 1.0f), UP(60)));
                    w.shake(5);
                    spray(fx, e.x, 1, 14, 0xffb8a68a, 60, 70, 0.6f);
                }
                break;
            case "roar":
                if (e.hit == 0 && t >= 0.12f) {
                    e.hit = 1;
                    w.hit(e.x - e.r, e.x + e.r, fx.mult, fx, E(PUSH(90, e.x), st("fear", 2)));
                    w.shake(3);
                }
                break;
            case "nova":
                if (e.hit == 0 && t >= 0.15f) {
                    e.hit = 1;
                    w.hit(e.x - e.r, e.x + e.r, e.m, fx, E(st("slow", 3, 0.6f)));
                }
                break;
            case "bell": {
                e.x = fx.ox;
                while (e.n < 3 && t >= BELL_AT[e.n]) {
                    e.n += 1;
                    w.hit(e.x - 32, e.x + 32, e.m, fx, e.n == 3 ? E(st("stun", 1.0f)) : NONE);
                    if (e.n == 3) w.shake(2);
                }
                break;
            }
            case "zero":
                if (e.hit == 0 && t >= 0.25f) {
                    e.hit = 1;
                    List<Foe> l = w.foes(e.x, e.r);
                    if (l != null) for (Foe f : l) if (Math.abs(f.x - e.x) <= e.r) w.hitOne(f.id, e.m * 0.3f, fx, E(st("freeze", 2, 0, e.m * 0.7f)));
                    w.shake(2);
                }
                break;
            case "lift":
                if (e.hit == 0 && t >= 0.2f) {
                    e.hit = 1;
                    List<Foe> l = w.foes(e.x, e.r);
                    if (l != null) {
                        for (Foe f : l) {
                            if (Math.abs(f.x - e.x) > e.r) continue;
                            w.hitOne(f.id, e.m * 0.2f, fx, E(st("lift", 1.4f, 0, e.m * 0.8f)));
                            e.ids = Arrays.copyOf(e.ids, e.ids.length + 1);
                            e.ids[e.ids.length - 1] = f.id;
                        }
                    }
                }
                if (e.hit != 0 && e.slam == 0 && t >= 1.62f) {
                    e.slam = fx.t;
                    e.pts = new ArrayList<>();
                    for (int id : e.ids) { Foe f = w.foe(id); if (f != null) e.pts.add(new float[] { f.x }); }
                    if (e.pts.isEmpty()) e.pts.add(new float[] { fx.tx });
                    w.shake(3);
                }
                break;
            default:
                break;
        }
        return t < e.life;
    }

    private static void drawWave(Ent e, Fx fx, Painter g) {
        final float t = e.age;
        final int c = fx.c, c2 = fx.c2;
        switch (e.mode) {
            case "gather": {
                if (t < 0.4f) {
                    for (int k = 0; k < 6; k++) {
                        float u = (t * 3 + k / 6f) % 1;
                        float r = e.r * (1 - u);
                        g.line(e.x - r, 2 + (k % 3) * 3, e.x - r + 4, 2 + (k % 3) * 3, c, 0.6f * u);
                        g.line(e.x + r, 2 + (k % 3) * 3, e.x + r - 4, 2 + (k % 3) * 3, c, 0.6f * u);
                    }
                    g.glow(e.x, 4, 10 + 10 * (t / 0.4f), c, 0.5f);
                } else {
                    float u = clamp((t - 0.4f) / 0.45f, 0, 1);
                    g.ring(e.x, 0, 4 + 22 * u, 2 + 6 * u, c, fade(u), 0, PI);
                    g.ring(e.x, 0, 3 + 16 * u, 1 + 4 * u, c2, fade(u) * 0.8f, 0, PI);
                    for (int k = -3; k <= 3; k++) g.line(e.x + k * 4 * u * 2, 0, e.x + k * 4 * u * 2 + k, 2, 0xff5a4a3a, fade(u));
                    g.glow(e.x, 2, 20, c, 0.7f * fade(u));
                }
                break;
            }
            case "roar": {
                for (int k = 0; k < 3; k++) {
                    float u = clamp((t - k * 0.1f) / 0.5f, 0, 1);
                    if (u <= 0 || u >= 1) continue;
                    float r = 4 + e.r * u;
                    g.ring(e.x, 14, r, r * 0.6f, c, fade(u) * 0.9f, -0.7f, 0.7f);
                    g.ring(e.x, 14, r, r * 0.6f, c, fade(u) * 0.9f, PI - 0.7f, PI + 0.7f);
                }
                g.glow(e.x + fx.dir * 3, 15, 12, c, 0.5f * fade(t / 0.7f));
                break;
            }
            case "nova": {
                float u = clamp(t / 0.45f, 0, 1);
                float r = 4 + e.r * u;
                g.ring(e.x, 6, r, r * 0.35f + 1, c, fade(u));
                g.ring(e.x, 6, r * 0.7f, r * 0.25f + 1, c2, fade(u) * 0.7f);
                for (int k = 0; k < 8; k++) {
                    float ang = (k / 8f) * TAU;
                    float sx = e.x + cos(ang) * r;
                    float sy = 6 + sin(ang) * (r * 0.35f + 1);
                    g.px(sx - 1, sy, 3, 1, WHITE, fade(u));
                    g.px(sx, sy - 1, 1, 3, WHITE, fade(u));
                }
                g.px(e.x - r, 0, r * 2, 1, 0xffeaf6ff, 0.5f * fade(u));
                g.glow(e.x, 7, 12 + 14 * u, c, 0.55f * fade(u));
                break;
            }
            case "bell": {
                float a = t < 0.15f ? t / 0.15f : t > e.life - 0.25f ? fade((t - (e.life - 0.25f)) / 0.25f) : 1;
                String swing = "b1";
                for (float s : BELL_AT) if (t >= s && t < s + 0.2f) swing = (t - s) < 0.1f ? "b0" : "b2";
                g.sprite("bell", swing, e.x, 24, false, a);
                g.glow(e.x, 28, 10, c, 0.6f * a);
                for (float s : BELL_AT) {
                    float u = (t - s) / 0.4f;
                    if (u < 0 || u > 1) continue;
                    g.ring(e.x, 8, 4 + 30 * u, 3 + 9 * u, c, fade(u));
                    g.ring(e.x, 8, 2 + 24 * u, 2 + 7 * u, c2, fade(u) * 0.6f);
                    g.glow(e.x, 26, 14, c2, 0.6f * fade(u));
                }
                break;
            }
            case "zero": {
                float u = clamp(t / 0.3f, 0, 1);
                float r = e.r * u;
                float f8 = fade(t / 0.8f);
                g.ring(e.x, 3, r, r * 0.25f + 1, WHITE, f8);
                g.ring(e.x, 3, r * 0.8f, r * 0.2f + 1, c, f8);
                for (int k = 0; k < 10; k++) {
                    float xx = e.x + ((k - 4.5f) / 4.5f) * r;
                    float h = 2 + ((k * 7) % 4);
                    g.px(xx, 0, 1, h * u, c, 0.9f * f8);
                    g.px(xx, h * u, 1, 1, WHITE, f8);
                }
                g.px(e.x - r, 0, r * 2, 1, 0xffeaf6ff, 0.7f * f8);
                g.glow(e.x, 6, 10 + r, c, 0.6f * f8);
                break;
            }
            case "lift": {
                if (t < 0.4f) {
                    float u = t / 0.4f;
                    g.ring(e.x, 1, 6 + e.r * u, 2 + 4 * u, c, fade(u));
                    g.glow(fx.ox + fx.dir * 6, fx.hand + 4, 8, c, 0.7f);
                }
                if (e.slam != 0 && fx.t - e.slam < 0.3f && e.pts != null) {
                    float u = (fx.t - e.slam) / 0.3f;
                    for (float[] p : e.pts) {
                        float x = p[0];
                        float px0 = x + 3;
                        float py0 = 40;
                        for (int k = 1; k <= 5; k++) {
                            float nx = k == 5 ? x : x + (k % 2 != 0 ? -2 : 2);
                            float ny = 40 - 8 * k;
                            g.line(px0, py0, nx, ny, WHITE, fade(u));
                            g.line(px0 + 1, py0, nx + 1, ny, c, fade(u) * 0.7f);
                            px0 = nx;
                            py0 = ny;
                        }
                        g.glow(x, 2, 12, c, 0.9f * fade(u));
                    }
                }
                break;
            }
            default:
                break;
        }
    }

    /* ── strike: 내리꽂기 · 표식 ── */

    private static float sOr1(Ent e) { return e.s != 0 ? e.s : 1; }

    private static boolean stepStrike(Ent e, Fx fx, float dt, World w) {
        final float t = e.age;
        switch (e.mode) {
            case "scythe": {
                Foe f = e.id != NO ? w.foe(e.id) : null;
                if (f != null && t < 0.5f) { e.x = f.x; e.y = f.y; }
                if (e.hit == 0 && t >= 0.5f) {
                    e.hit = 1;
                    if (f != null) w.hitOne(e.id, e.m * 0.8f, fx, E(st("exec", 0, 0.35f)));
                    w.hit(e.x - 9, e.x + 9, e.m * 0.2f, fx, NONE);
                    w.shake(4);
                    spray(fx, e.x, 6, 8, fx.c2, 30, 60, 0.5f);
                }
                break;
            }
            case "sword": {
                Foe f = e.id != NO ? w.foe(e.id) : null;
                if (f != null && t < e.drop) e.x = f.x;
                if (e.hit == 0 && t >= e.drop + 0.1f) {
                    e.hit = 1;
                    w.hit(e.x - 5, e.x + 5, e.m, fx, NONE);
                    spray(fx, e.x, 1, 5, fx.c2, 25, 40, 0.35f);
                    w.shake(1);
                }
                break;
            }
            case "pillar":
                if (e.hit == 0 && t >= 0.3f) {
                    e.hit = 1;
                    w.hit(e.x - 8, e.x + 8, e.m, fx, NONE);
                }
                break;
            case "heal":
                if (e.hit == 0) { e.hit = 1; w.heal(0.06f); }
                break;
            case "chain": {
                Foe f = w.foe(e.id);
                if (f != null) { e.x = f.x; e.y = f.y; e.s = f.s; }
                if (e.hit == 0 && t >= 0.2f) {
                    e.hit = 1;
                    w.hitOne(e.id, e.m, fx, E(st("root", 2, 0, 0, "chain"), st("burn", 2, 0, 0.05f)));
                }
                break;
            }
            case "arrow":
                if (e.hit == 0 && t >= 0.22f) {
                    e.hit = 1;
                    w.hit(e.x - 3, e.x + 3, e.m, fx, NONE);
                    spray(fx, e.x, 1, 2, 0xffb8a68a, 15, 20, 0.3f);
                }
                break;
            case "reticle": {
                Foe f = e.id != NO ? w.foe(e.id) : null;
                if (f != null) { e.x = f.x; e.y = f.y; e.s = f.s; }
                if (e.hit == 0 && t >= 0.85f) {
                    e.hit = 1;
                    if (f != null) w.hitOne(e.id, e.m, fx, E(st("crit", 0), st("stun", 1.0f)));
                    else w.hit(e.x - 5, e.x + 5, e.m, fx, E(st("crit", 0)));
                    w.shake(3);
                    e.shotT = fx.t;
                }
                break;
            }
            case "bounty": {
                Foe f = w.foe(e.id);
                if (f != null) { e.x = f.x; e.y = f.y; e.s = f.s; }
                if (e.hit == 0 && t >= 0.15f) {
                    e.hit = 1;
                    w.hitOne(e.id, e.m, fx, E(st("mark", 6, 0, fx.mult * 0.8f, "")));
                }
                break;
            }
            case "plane":
                break;
            case "meteor":
                if (e.hit == 0 && t >= 1.0f) {
                    e.hit = 1;
                    w.hit(e.x - 18, e.x + 18, e.m, fx, E(PUSH(100, e.x), UP(80)));
                    w.shake(7);
                    boom(fx, "fire", e.x, 3, 20, 0.7f);
                    for (int k = 0; k < 8; k++) bit(fx, e.x, 4, R(-70, 70), R(60, 130), R(0.6f, 0.9f), k % 2 != 0 ? 0xff5a4a3a : fx.c, 2, 260);
                }
                break;
            case "spikes": {
                final int d = fx.dir;
                while (e.n < 10 && t >= e.n * 0.045f) {
                    float sx = fx.x + d * (6 + e.n * 6);
                    // [x, t]
                    e.list.add(new float[] { sx, fx.t });
                    for (Foe f : touching(w, sx, 3, 3, false)) {
                        if (e.hits.contains(f.id)) continue;
                        e.hits.add(f.id);
                        w.hitOne(f.id, e.m, fx, E(UP(90), st("slow", 2, 0.4f)));
                    }
                    e.n += 1;
                }
                break;
            }
            case "bloom": {
                Foe f = w.foe(e.id);
                if (f != null) { e.x = f.x; e.y = f.y; }
                if (e.hit == 0 && t >= 0.25f) {
                    e.hit = 1;
                    w.hit(e.x - 8, e.x + 8, e.m, fx, E(st("freeze", 1.0f)));
                }
                break;
            }
            case "link": {
                e.pts = new ArrayList<>();
                for (int id : e.ids) { Foe f = w.foe(id); if (f != null) e.pts.add(new float[] { f.x, bodyY(f) }); }
                if (e.hit == 0 && t >= 0.25f) {
                    e.hit = 1;
                    float g = (float) Math.floor(R(1, 1e6f));
                    for (int id : e.ids) w.hitOne(id, e.m, fx, E(new St("link", 3.5f, 0.5f, 0, "", g)));
                }
                break;
            }
            case "hex": {
                Foe f = w.foe(e.id);
                if (f != null) { e.x = f.x; e.y = f.y; e.s = f.s; }
                if (e.hit == 0 && t >= 0.3f) {
                    e.hit = 1;
                    w.hitOne(e.id, e.m, fx, E(st("frog", 3)));
                    spray(fx, e.x, 6, 10, 0xffd8c8ff, 30, 40, 0.5f, 20);
                }
                break;
            }
            default:
                break;
        }
        return t < e.life;
    }

    private static void drawStrike(Ent e, Fx fx, Painter g) {
        final float t = e.age;
        final int c = fx.c, c2 = fx.c2;
        switch (e.mode) {
            case "scythe": {
                float top = 10 + 8 * sOr1(e);
                if (t < 0.5f) {
                    float a = clamp(t / 0.25f, 0, 1);
                    g.sprite("scythe", "up", e.x - fx.dir * 4, e.y + top, fx.dir < 0, a * 0.9f);
                    g.glow(e.x, e.y + top + 6, 12, c, 0.5f * a);
                    g.disc(e.x, 0.5f, 6, 0xff1a1030, 0.4f * a);
                } else {
                    float u = clamp((t - 0.5f) / 0.4f, 0, 1);
                    g.sprite("scythe", "down", e.x, e.y + 2, fx.dir < 0, fade(u));
                    g.ring(e.x, e.y + 8, 10, 10, c2, fade(u), fx.dir > 0 ? -1.4f : PI - 0.2f, fx.dir > 0 ? 0.2f : PI + 1.4f);
                    g.glow(e.x, e.y + 6, 16, c, 0.8f * fade(u));
                }
                break;
            }
            case "sword": {
                final float top = 30;
                if (t < e.drop) {
                    float a = clamp(t / 0.2f, 0, 1);
                    g.sprite("sword", "s", e.x, top + sin(t * 6 + e.x) * 1.2f, false, a);
                    g.glow(e.x, top + 6, 7, c2, 0.6f * a);
                } else if (t < e.drop + 0.1f) {
                    float u = (t - e.drop) / 0.1f;
                    float y = top * (1 - u);
                    g.sprite("sword", "s", e.x, y, false, 1);
                    g.line(e.x, y + 14, e.x, y + 26, c2, 0.6f);
                    g.glow(e.x, y + 4, 8, c, 0.8f);
                } else {
                    float u = (t - e.drop - 0.1f) / (e.life - e.drop - 0.1f);
                    g.sprite("sword", "s", e.x, -4, false, fade(u));
                    g.ring(e.x, 0.5f, 3 + 8 * u, 1 + 2 * u, c2, fade(u));
                    g.glow(e.x, 3, 10, c, 0.7f * fade(u));
                }
                break;
            }
            case "pillar": {
                float top = g.H() + 2;
                float u = t / e.life;
                if (t < 0.3f) {
                    float k = t / 0.3f;
                    g.ring(e.x, 1, 9 - 5 * k, 2, c, 0.8f);
                    g.glow(e.x, 2, 6, c, 0.5f * k);
                } else {
                    float a = fade((t - 0.3f) / 0.5f);
                    g.px(e.x - 3, 0, 7, top, c, a * 0.5f);
                    g.px(e.x - 1, 0, 3, top, c2, a * 0.85f);
                    g.px(e.x - 5, 0, 1, top, c, a * 0.25f);
                    g.px(e.x + 5, 0, 1, top, c, a * 0.25f);
                    g.ring(e.x, 1, 4 + 10 * (u - 0.3f), 2 + 2 * u, c2, a);
                    g.glow(e.x, 3, 16, c, 0.8f * a);
                    g.glow(e.x, top / 2, 10, c, 0.35f * a);
                }
                break;
            }
            case "heal": {
                float u = t / e.life;
                float x = fx.ox;
                g.ring(x, 1, 6 + 4 * u, 2, 0xff6fdc8c, fade(u));
                for (int k = 0; k < 4; k++) {
                    float yy = (t * 30 + k * 6) % 22;
                    g.px(x - 6 + k * 4, yy, 1, 3, 0xffb8ffcf, fade(u));
                    g.px(x - 7 + k * 4, yy + 1, 3, 1, 0xffb8ffcf, fade(u));
                }
                g.glow(x, 10, 14, 0xff6fdc8c, 0.5f * fade(u));
                break;
            }
            case "chain": {
                float a = t < 0.2f ? t / 0.2f : t > e.life - 0.3f ? fade((t - (e.life - 0.3f)) / 0.3f) : 1;
                float top = e.y + 6 * sOr1(e);
                float grow = clamp(t / 0.2f, 0, 1);
                for (int sx = -6; sx <= 6; sx += 12) {
                    float ax = e.x + sx;
                    float bx = lerp(ax, e.x, grow);
                    float by = lerp(0, top, grow);
                    final int n = 6;
                    for (int k = 0; k <= n; k++) {
                        float px = lerp(ax, bx, k / (float) n);
                        float py = lerp(0, by, k / (float) n);
                        g.px(px, py, 1, 1, k % 2 != 0 ? c : c2, a);
                    }
                }
                g.glow(e.x, top, 7, c, 0.5f * a);
                break;
            }
            case "arrow": {
                float top = g.H() + 4;
                if (t < 0.22f) {
                    float u = t / 0.22f;
                    float y = top * (1 - u);
                    float x = e.x + (1 - u) * 6 * fx.dir;
                    g.px(x, y + 5, 1, 4, c, 0.3f);
                    g.px(x, y, 1, 4, 0xffd8c9a8, 1);
                    g.px(x - 1, y, 3, 1, c2, 1);
                    g.glow(x, y + 1, 5, c, 0.5f);
                } else {
                    float u = (t - 0.22f) / (e.life - 0.22f);
                    g.line(e.x, 0, e.x - fx.dir, 4, 0xffc9a26b, fade(u));
                    g.px(e.x - fx.dir - (fx.dir > 0 ? 1 : 0), 4, 2, 1, c, fade(u));
                    g.ring(e.x, 0.5f, 2 + 5 * u, 1 + u, c, fade(u));
                    g.glow(e.x, 2, 5, c, 0.5f * fade(u));
                }
                break;
            }
            case "reticle": {
                float by = e.y + 5 * sOr1(e);
                if (t < 0.85f) {
                    float u = t / 0.85f;
                    float r = 12 - 7 * u;
                    g.ring(e.x, by, r, r, c, 0.9f);
                    g.line(e.x + (r - 2), by, e.x + (r + 3), by, c, 0.9f);
                    g.line(e.x - (r - 2), by, e.x - (r + 3), by, c, 0.9f);
                    g.line(e.x, by + (r - 2), e.x, by + (r + 3), c, 0.9f);
                    g.line(e.x, by - (r - 2), e.x, by - (r + 3), c, 0.9f);
                    g.glow(e.x, by, 6, c, 0.3f + 0.5f * u);
                    g.line(fx.ox + fx.dir * 7, fx.hand, e.x, by, c, 0.15f + 0.2f * (floor(t * 20) % 2));
                } else {
                    float u = (fx.t - (e.shotT != 0 ? e.shotT : fx.t)) / 0.2f;
                    g.line(fx.ox + fx.dir * 7, fx.hand, e.x, by, WHITE, fade(u));
                    g.disc(e.x, by, 4 * fade(u), c2, fade(u));
                    g.glow(e.x, by, 14, c, 0.9f * fade(u));
                }
                break;
            }
            case "bounty": {
                float a = fade((t - 0.6f) / 0.3f);
                float by = e.y + 10 * sOr1(e) + 6;
                if (t < 0.15f) {
                    float u = t / 0.15f;
                    g.line(fx.ox + fx.dir * 6, fx.hand, lerp(fx.ox + fx.dir * 6, e.x, u), lerp(fx.hand, by - 4, u), c2, 0.9f);
                }
                g.disc(e.x, by, 2.5f, c, a);
                g.px(e.x, by - 2, 1, 5, 0xff8a5a00, a);
                g.glow(e.x, by, 8, c, 0.7f * a);
                break;
            }
            case "plane": {
                float u = t / e.life;
                float b0 = fx.x - fx.dir * 30;
                float x = b0 + fx.dir * 130 * u;
                g.sprite("plane", "p", x, 36, fx.dir < 0, 1);
                g.px(x - 8, 0, 16, 1, 0xff000000, 0.25f);
                g.glow(x - fx.dir * 7, 38, 5, 0xffff9f43, 0.6f);
                break;
            }
            case "meteor": {
                float u = clamp(t / 1.0f, 0, 1);
                g.disc(e.x, 0.5f, 3 + 9 * u, 0xff000000, 0.25f + 0.2f * u);
                g.ring(e.x, 0.5f, 4 + 12 * u, 1 + 2 * u, c, 0.5f * u);
                if (t >= 0.4f && t < 1.0f) {
                    float k = (t - 0.4f) / 0.6f;
                    float mx = lerp(e.x - fx.dir * 34, e.x, k);
                    float my = lerp(48, 2, k);
                    for (int j = 1; j <= 6; j++) g.disc(mx - fx.dir * j * 3, my + j * 4, 4 - j * 0.5f, j < 3 ? c2 : c, 0.6f - j * 0.08f);
                    g.disc(mx, my, 4.5f, 0xff5a3a2a, 1);
                    g.disc(mx + fx.dir, my + 1, 2.5f, c, 1);
                    g.glow(mx, my, 18, c, 0.9f);
                }
                if (t >= 1.0f) {
                    float k = (t - 1.0f) / (e.life - 1.0f);
                    g.px(e.x - 12, 0, 24, 1, 0xff3a2a2a, fade(k));
                    g.glow(e.x, 2, 14, c, 0.6f * fade(k));
                }
                break;
            }
            case "spikes": {
                for (float[] s : e.list) {
                    float u = (fx.t - s[1]) / 0.9f;
                    if (u > 1) continue;
                    int h = Math.round(Math.min(1, u * 6) * 9 * (u > 0.7f ? fade((u - 0.7f) / 0.3f) : 1));
                    for (int j = 0; j < h; j++) {
                        int wd = Math.max(1, Math.round(5 * (1 - j / (float) (h + 1))));
                        g.px(s[0] - (wd / 2), j, wd, 1, j > h - 3 ? WHITE : c, 0.95f);
                    }
                    g.glow(s[0], h / 2f, 6, c2, 0.4f * fade(u));
                }
                break;
            }
            case "bloom": {
                float u = t / e.life;
                float by = e.y + 6;
                float r = u < 0.5f ? 2 + 6 * (u / 0.5f) : 8 * fade((u - 0.5f) / 0.5f) + 2;
                for (int k = 0; k < 6; k++) {
                    float ang = (k / 6f) * TAU + t * 2;
                    g.line(e.x, by, e.x + cos(ang) * r, by + sin(ang) * r, k % 2 != 0 ? c : WHITE, 0.9f);
                }
                g.glow(e.x, by, 10, c, 0.8f * (u < 0.5f ? u * 2 : fade((u - 0.5f) / 0.5f)));
                break;
            }
            case "link": {
                float a = t < 0.25f ? t / 0.25f : t > e.life - 0.3f ? fade((t - (e.life - 0.3f)) / 0.3f) : 0.85f;
                List<float[]> pts = e.pts != null ? e.pts : Collections.<float[]>emptyList();
                for (int i = 1; i < pts.size(); i++) {
                    float x0 = pts.get(i - 1)[0];
                    float y0 = pts.get(i - 1)[1];
                    float x1 = pts.get(i)[0];
                    float y1 = pts.get(i)[1];
                    int n = Math.max(4, Math.round(Math.abs(x1 - x0) / 3));
                    for (int k = 0; k <= n; k++) {
                        float u = k / (float) n;
                        float sag = sin(u * PI) * -3;
                        g.px(lerp(x0, x1, u), lerp(y0, y1, u) + sag + sin(t * 6 + k) * 0.5f, 1, 1, k % 2 != 0 ? c : c2, a);
                    }
                }
                for (float[] p : pts) {
                    g.ring(p[0], p[1], 3, 3, c, a * 0.8f);
                    g.glow(p[0], p[1], 7, c, 0.5f * a);
                }
                if (pts.isEmpty()) g.glow(fx.ox, fx.hand, 6, c, 0.5f * a);
                break;
            }
            case "hex": {
                float a = fade((t - 0.4f) / 0.4f);
                float u = clamp(t / 0.3f, 0, 1);
                g.ring(e.x, 0.5f, 9 * u, 2.5f * u, c, a);
                g.ring(e.x, 0.5f, 6 * u, 1.5f * u, c2, a * 0.8f);
                for (int k = 0; k < 5; k++) {
                    float ang = (k / 5f) * TAU + t * 3;
                    g.px(e.x + cos(ang) * 8 * u, 0.5f + sin(ang) * 2 * u, 1, 2, c2, a);
                }
                g.glow(e.x, 4, 10, c, 0.6f * a);
                break;
            }
            default:
                break;
        }
    }

    /* ── boom: 폭발 · 번쩍임 그림 ── */

    private static void drawBoom(Ent e, Fx fx, Painter g) {
        final float u = clamp(e.age / e.life, 0, 1);
        final float a = fade(u);
        final float x = e.x, y = e.y, r = e.r;
        final int c = e.c != 0 ? e.c : fx.c;
        final int c2 = e.c2 != 0 ? e.c2 : fx.c2;
        switch (e.mode) {
            case "fire":
            case "smoke": {
                if ("smoke".equals(e.mode)) {
                    for (int k = 0; k < 5; k++) g.disc(x + cos(k * 1.3f) * r * 0.5f * u, y + 2 + k * u * 2, r * 0.35f * (0.5f + u), 0xff6a6f7a, 0.5f * a);
                }
                g.disc(x, y + 1, r * (0.3f + 0.6f * u), c, 0.75f * a);
                g.disc(x, y + 1, r * (0.2f + 0.4f * u), c2, a);
                g.ring(x, y, r * (0.5f + 0.8f * u), r * (0.3f + 0.5f * u), c, 0.7f * a);
                g.glow(x, y + 2, r * 1.6f, c, 0.9f * a);
                break;
            }
            case "holy":
            case "arcane":
            case "plasma":
            case "frost":
            case "poison":
            case "wind": {
                int col = "frost".equals(e.mode) ? 0xffbfe8ff : "poison".equals(e.mode) ? 0xff9be15d : "wind".equals(e.mode) ? 0xffd8fff0 : c;
                g.ring(x, y, r * (0.3f + u), r * (0.2f + 0.6f * u), col, a);
                g.ring(x, y, r * 0.7f * (0.3f + u), r * 0.5f * (0.2f + 0.6f * u), c2, a * 0.7f);
                if ("holy".equals(e.mode)) g.px(x, y, 1, r * 1.5f * a, c2, a);
                if ("frost".equals(e.mode)) for (int k = 0; k < 6; k++) g.px(x + cos(k) * r * u, y + sin(k) * r * 0.5f * u, 1, 1, WHITE, a);
                g.glow(x, y + 2, r * 1.4f, col, 0.8f * a);
                break;
            }
            case "slash": {
                for (int k = -4; k <= 4; k++) {
                    float th = k * 0.3f;
                    g.px(x + fx.dir * cos(th) * r, y + sin(th) * r, 1, 1, c2, a);
                    if (Math.abs(k) < 3) g.px(x + fx.dir * cos(th) * (r - 2), y + sin(th) * (r - 2), 1, 1, c, a);
                }
                g.glow(x, y, r + 4, c, 0.6f * a);
                break;
            }
            case "shield":
                g.ring(x, y, r * (0.5f + u), r * (0.6f + u), c, a, -1.2f, 1.2f);
                g.ring(x, y, r * (0.3f + u), r * (0.4f + u), c2, a, -1, 1);
                g.glow(x, y, r + 6, c, 0.8f * a);
                break;
            case "blood":
                for (int k = 0; k < 4; k++) g.line(x - 4 + k * 2, y + 4 - k, x + 4 - k * 2, y - 4 + k, k % 2 != 0 ? c : c2, a);
                g.glow(x, y, r + 2, c, 0.6f * a);
                break;
            case "howl":
                for (int k = 0; k < 3; k++) {
                    float rr = 3 + (u + k * 0.3f) * r;
                    g.ring(x, y, rr, rr * 0.6f, c, a * 0.6f, -0.8f, 0.8f);
                    g.ring(x, y, rr, rr * 0.6f, c, a * 0.6f, PI - 0.8f, PI + 0.8f);
                }
                g.glow(x, y, r, c, 0.3f * a);
                break;
            case "muzzle":
                g.glow(x, y, r, 0xfffff3a8, 0.9f * a);
                g.px(x - 1, y, 3, 1, WHITE, a);
                g.px(x, y - 1, 1, 3, WHITE, a);
                break;
            case "spark":
            case "hitspark":
                for (int k = 0; k < 4; k++) {
                    float ang = k * 1.57f + 0.4f;
                    g.line(x, y, x + cos(ang) * r * (0.5f + u), y + sin(ang) * r * (0.5f + u), k % 2 != 0 ? c : WHITE, a);
                }
                g.glow(x, y, r + 3, c, 0.7f * a);
                break;
            case "stuck":
                g.line(x, 0, x - fx.dir, 3, 0xffc9a26b, a);
                g.px(x - fx.dir, 3, 1, 1, c, a);
                g.glow(x, 1, 3, c, 0.3f * a);
                break;
            default:
                g.disc(x, y, r * (1 - u), c, a);
                g.glow(x, y, r + 3, c, 0.6f * a);
                break;
        }
    }

    /* ───────────── 몬스터 상태 이상 (필드가 몬스터마다 들고, 위에 그린다) ───────────── */

    /** 몬스터 상태 이상 (스킬 효과): 남은 시간(초)과 세기 (battle.js 의 freshStatus) */
    static final class Status {
        float slow, slowV, stun, root, freeze, freezeM;
        String rootLook = "";
        float burn, burnM, burnSpread, burnTick, spreadT, bleed, bleedM, bleedTick;
        float poison, poisonM, poisonTick, fear, fearX, vuln, vulnV;
        int poisonN;
        float frog, frogT, lift, liftM, link, linkV, linkG, mark, markM;
    }

    /**
     * 몬스터 하나의 상태 그림 (battle.js 의 drawStatus).
     * (x, y) = 발밑 가운데, w · h = 몸 폭 · 높이, t = 몬스터 시간
     */
    static void drawStatus(float x, float y, float w, float h, Status s, float t, Painter g) {
        if (s == null) return;
        final float top = y + h;
        if (s.freeze > 0) {
            g.px(x - w / 2 - 1, y, w + 2, h + 1, 0xffbfe8ff, 0.45f);
            g.px(x - w / 2 - 1, y + h, w + 2, 1, WHITE, 0.8f);
            g.px(x - w / 2 + 1, y + 2, 1, h - 3, WHITE, 0.6f);
            g.glow(x, y + h / 2, w, 0xff9fd8ff, 0.35f);
        }
        if (s.stun > 0) {
            for (int k = 0; k < 3; k++) {
                float ang = t * 6 + (k * TAU) / 3;
                g.px(x + cos(ang) * 5, top + 2 + sin(ang) * 1.5f, 1, 1, 0xffffe066, 1);
            }
            g.glow(x, top + 2, 4, 0xffffe066, 0.4f);
        }
        if (s.root > 0) {
            String look = s.rootLook == null || s.rootLook.isEmpty() ? "vine" : s.rootLook;
            int col = "chain".equals(look) ? 0xffffd447 : "trap".equals(look) ? 0xff9aa3b2 : 0xff4cd98a;
            for (int k = -1; k <= 1; k++) g.line(x + k * 3, 0, x + k * 2 + sin(t * 4 + k), 4, col, 0.9f);
            g.px(x - w / 2, 1, w, 1, col, 0.7f);
        }
        if (s.burn > 0 && floor(t * 10) % 2 != 0) {
            g.px(x + sin(t * 13) * w * 0.3f, y + h * 0.6f, 1, 2, 0xffff9f43, 0.9f);
            g.glow(x, y + h * 0.5f, 5, 0xffff7a3d, 0.4f);
        }
        if (s.poison > 0 && floor(t * 6) % 2 != 0) g.px(x + cos(t * 7) * w * 0.3f, top - 1 + ((t * 8) % 4), 1, 1, 0xff9be15d, 0.9f);
        if (s.bleed > 0 && floor(t * 8) % 3 == 0) g.px(x + sin(t * 11) * 2, y + h * 0.4f, 1, 1, 0xffff4d6d, 0.9f);
        if (s.slow > 0 && !(s.freeze > 0)) g.px(x - w / 2, y, w, 1, 0xff9fd8ff, 0.6f);
        if (s.fear > 0) { g.px(x, top + 2, 1, 3, 0xffd8c8ff, 1); g.px(x, top, 1, 1, 0xffd8c8ff, 1); }
        if (s.vuln > 0) { g.px(x + w / 2, top, 1, 2, 0xffff6d6d, 1); g.px(x + w / 2 - 1, top, 3, 1, 0xffff6d6d, 1); }
        if (s.lift > 0) { g.ring(x, y - 1, 5 + sin(t * 10), 1.5f, 0xffbfe8ff, 0.7f); g.glow(x, y - 1, 6, 0xffbfe8ff, 0.4f); }
        if (s.mark > 0) { g.disc(x, top + 5, 2, 0xffffd447, 1); g.px(x, top + 3, 1, 4, 0xff8a5a00, 1); g.glow(x, top + 5, 5, 0xffffd447, 0.5f); }
        if (s.link > 0) g.ring(x, y + h / 2, w / 2 + 2, h / 2 + 1, 0xff7fe3ff, 0.45f);
    }

    /* ───────────── 기본 공격 투사체 ───────────── */

    /** 원거리 기본 공격 한 발 */
    static final class Shot {
        String kind = "arrow";
        float x, y, vx, vy, t, life, wob;
        int dir = 1, color = 0xffffffff, glow;
        boolean boss, dead;
        /** 과열 화염탄 (불붙은 탄) */
        boolean fire;
        float[] roll;
    }

    /** 맞은 자리 빛 (투사체 · 총구) */
    static final class HitFx {
        String kind;
        float x, y, t, life;
        int color;
    }

    /**
     * 원거리 기본 공격 한 발 (밀쳐내기 없음). 목표 높이(ty)가 있으면 그 거리에서 목표 높이에 닿도록 조금씩 내려간다.
     * 다 날아가면(사거리 × 1.3) 사라진다. glow = 원소 빛깔 (0 이면 없음)
     */
    static Shot makeShot(Attack atk, float x, float y, int dir, float tx, float ty, int color, int glow) {
        Shot s = new Shot();
        float speed = Math.max(1, atk.speed);
        float dist = !Float.isNaN(tx) ? Math.max(4, Math.abs(tx - x)) : atk.range;
        s.kind = atk.proj == null || atk.proj.isEmpty() ? "arrow" : atk.proj;
        s.x = x;
        s.y = y;
        s.dir = dir == 0 ? 1 : dir;
        s.vx = s.dir * speed;
        s.vy = !Float.isNaN(ty) ? ((ty - y) * speed) / dist : 0;
        s.color = color;
        s.life = (atk.range * 1.3f) / speed;
        s.glow = glow;
        return s;
    }

    static boolean stepShot(Shot s, float dt) {
        s.t += dt;
        s.x += s.vx * dt;
        s.y = Math.max(1, s.y + s.vy * dt);
        if ("magic".equals(s.kind)) s.wob = (float) Math.sin(s.t * 30) * 0.8f;
        return s.t < s.life;
    }

    static void drawShot(Shot s, Painter g) {
        int d = s.dir;
        float y = s.y + s.wob;
        int glow = s.glow != 0 ? s.glow : s.color;
        if (s.fire) {
            // 과열 화염탄: 불붙은 탄
            g.disc(s.x, y, 1.5f, 0xffff7a3d, 1);
            g.px(s.x - d * 2, y, 2, 1, 0xffffe066, 1);
            g.glow(s.x, y, 6, 0xffff5a2a, 0.85f);
            return;
        }
        if ("magic".equals(s.kind)) {
            g.px(s.x - d * 3, y, 1, 1, s.color, 0.5f);
            g.px(s.x - d * 5, y, 1, 1, s.color, 0.25f);
            g.disc(s.x, y, 1.5f, s.color, 1);
            g.px(s.x, y, 1, 1, 0xffffffff, 1);
            g.glow(s.x, y, 6, glow, 0.75f);
        } else if ("bullet".equals(s.kind)) {
            g.line(s.x - d * 5, y, s.x - d, y, s.color, 0.55f);
            g.px(s.x, y, 1, 1, 0xfffffbe0, 1);
            g.glow(s.x, y, 3, glow, 0.55f);
        } else {
            g.line(s.x - d * 5, y, s.x - d, y, 0xffc9a26b, 1);
            g.px(s.x, y, 1, 1, 0xffeef3fa, 1);
            g.px(s.x - d * 5, y + 1, 1, 1, s.color, 1);
            g.px(s.x - d * 5, y - 1, 1, 1, s.color, 1);
            if (s.glow != 0) g.glow(s.x, y, 4, s.glow, 0.6f);
        }
    }

    /** 원거리 공격이 맞은 자리 */
    static void drawShotHit(String kind, float x, float y, int color, float u, Painter g) {
        float a = fade(u);
        if ("magic".equals(kind)) {
            g.ring(x, y, 2 + 4 * u, 2 + 4 * u, color, a);
            g.glow(x, y, 7, color, 0.6f * a);
        } else {
            g.px(x, y, 1, 1, 0xffffffff, a);
            g.glow(x, y, 4, color, 0.5f * a);
        }
    }
}
