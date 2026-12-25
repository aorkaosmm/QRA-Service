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

    static float clamp(float v, float a, float b) { return Math.max(a, Math.min(b, v)); }

    static float lerp(float a, float b, float u) { return a + (b - a) * u; }

    static float easeOut(float u) { return 1 - (1 - u) * (1 - u); }

    static float easeIn(float u) { return u * u; }

    static float fade(float u) { return clamp(1 - u, 0, 1); }

    static int sign(float v) { return v > 0 ? 1 : v < 0 ? -1 : 0; }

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
        String job = "", name = "", mech = "legend";
        int color = WHITE, color2 = WHITE;
        float cd = 7, mult = 1, reach = 40;
        /** 전설 무기 고유 스킬이면 동작표 (아니면 null) */
        LegendFx.Seq legend;

        /** 용사가 움직이지 않는 스킬인가 (직업 스킬) */
        boolean still() { return legend == null || legend.still; }

        static Auto parse(JSONObject o) {
            Auto a = new Auto();
            if (o == null) return a;
            a.job = o.optString("job", "");
            a.name = o.optString("name", "");
            a.mech = o.optString("mech", "legend");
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
        String mech = "legend", name = "";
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
        fx.mech = a.mech;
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
            case "boom": return e.age < e.life;
            case "lg": return LegendFx.step(e.lg, e.age, fx, w);
            default: return false;
        }
    }

    private static void draw(Ent e, Fx fx, Painter g) {
        switch (e.k) {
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

    static float aimX(Fx fx, Foe f) { return f != null ? f.x : fx.tx; }

    /** 시전한 쪽에서 앞으로 lo~hi 사이로 맞춘 x */
    static float along(Fx fx, float x, float lo, float hi) { return fx.x + fx.dir * clamp((x - fx.x) * fx.dir, lo, hi); }

    static float inside(World w, float x) { return inside(w, x, 6); }

    static float inside(World w, float x, float pad) { float[] b = w.bounds(); return clamp(x, b[0] + pad, b[1] - pad); }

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

    static void setMv(Fx fx, float x, float y, String pose) { setMv(fx, x, y, pose, 1, fx.dir); }

    static void setMv(Fx fx, float x, float y, String pose, float a) { setMv(fx, x, y, pose, a, fx.dir); }

    static void setMv(Fx fx, float x, float y, String pose, float a, int face) {
        Mv m = new Mv();
        m.x = x; m.y = y; m.pose = pose; m.a = a; m.face = face;
        fx.mv = m;
    }

    /* ── 조각 (한 시전 안의 움직이는 것 하나) ── */

    /**
     * 조각 하나. 종류(k) = mv · proj · zone · pet · beam · wave · strike · boom, mode = 그 안의 모양.
     * 칸은 skillfx.js 의 조각과 같은 이름 (hit 모드 문자열 = hm, 한 번만 쓰는 hit 깃발 = hit, 0 = 아직)
     */
    static final class Ent {
        /** 동작표 진행 상태 */
        LegendFx.Run lg;
        String k = "", mode = "";
        float t0, age, life = 1, x, y, r;
        int c, c2;
        boolean done;
    }

    /** 직업 · 전설 스킬은 모두 동작표(LegendFx)로 움직인다. 동작표가 없는 옛 설정이면 아무것도 하지 않고 끝난다 */
    private static void cast(Fx fx, World w) {
        if (fx.lg != null) LegendFx.cast(fx, w);
    }

    /* ───────────── 조각 진행 ───────────── */

    /* ── mv: 용사 움직임 ── */

    /* ── proj: 투사체 ── */

    /* ── zone: 장판 · 벽 ── */

    /* ── pet: 소환수 ── */

    /* ── beam: 광선 ── */

    /* ── wave: 퍼지는 파동 ── */

    private static final float[] BELL_AT = { 0.3f, 0.75f, 1.2f };

    /* ── strike: 내리꽂기 · 표식 ── */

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
    /** 원거리 평타가 나가는 자리 (skillfx.js SHOT_FROM): 총구 · 활에 메긴 화살촉 · 지팡이 끝 */
    static float shotFwd(String proj) {
        return "bullet".equals(proj) ? 12 : "magic".equals(proj) ? 13 : 15;
    }

    static float shotUp(String proj) {
        return "magic".equals(proj) ? 3 : 5;
    }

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
