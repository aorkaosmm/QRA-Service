package com.calendarrpg.app;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * 필드 스킬 이펙트 · 기본 공격 투사체. Windows 작업표시줄 필드(desktop/src/renderer/battle/skillfx.js)와 같은 규칙 · 같은 그림.
 * 좌표는 필드 도트 단위: x = 오른쪽, y = 땅(0)에서 위로. 그리기는 Painter 의 기본 도형 5개만 쓴다.
 *   px(x, y, w, h, color, a)  — 왼쪽 아래가 (x, y)인 사각형
 *   glow(x, y, r, color, a)   — 더해지는 빛(광원)
 *   line · ring(타원 테두리, 라디안 0 = 오른쪽, 위가 +) · disc(채운 원)
 * 피해는 World 로 알린다: hit(x0, x1, m, fx) = [x0, x1] 안의 적에게 공격력 × m, near(x, range) = 가까운 적 x 목록,
 * any(x0, x1) = 그 사이에 적이 있는지, burst = 파편.
 */
final class SkillFx {
    private SkillFx() { }

    static final float TAU = (float) (Math.PI * 2);
    static final float PI = (float) Math.PI;
    private static final Random RND = new Random();

    static float R(float a, float b) { return a + RND.nextFloat() * (b - a); }

    static float clamp(float v, float a, float b) { return Math.max(a, Math.min(b, v)); }

    static float fade(float u) { return clamp(1 - u, 0, 1); }

    static int sign(float v) { return v > 0 ? 1 : v < 0 ? -1 : 0; }

    /** '#rrggbb' → ARGB (불투명) */
    static int hex(String s, int def) {
        if (s == null) return def;
        String h = s.trim();
        if (h.startsWith("#")) h = h.substring(1);
        if (h.length() != 6) return def;
        try { return 0xff000000 | Integer.parseInt(h, 16); } catch (NumberFormatException e) { return def; }
    }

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
    }

    /** 스킬 피해를 받는 쪽 (필드는 슬라임, 보스전은 보스) */
    interface World {
        int hit(float x0, float x1, float m, Fx fx);

        float[] near(float x, float range);

        boolean any(float x0, float x1);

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

    /** 자동 시전 스킬 하나 (skills.js 의 autoSkillOf · 패시브 · 장비 옵션 반영) */
    static final class Auto {
        String job = "", name = "", fx = "nova", shape = "";
        int color = 0xffffffff, color2 = 0xffffffff, n = 1;
        float cd = 7, mult = 1, reach = 60;

        static Auto parse(JSONObject o) {
            Auto a = new Auto();
            if (o == null) return a;
            a.job = o.optString("job", "");
            a.name = o.optString("name", "");
            a.fx = o.optString("fx", "nova");
            a.shape = o.optString("shape", "");
            a.color = hex(o.optString("color", null), 0xffffffff);
            a.color2 = hex(o.optString("color2", null), 0xffffffff);
            a.n = Math.max(1, o.optInt("n", 1));
            a.cd = (float) Math.max(1, o.optDouble("cd", 7));
            a.mult = (float) o.optDouble("mult", 1);
            a.reach = (float) o.optDouble("reach", 60);
            return a;
        }
    }

    /** 피해 시각 하나 */
    static final class Hit {
        float at, x0, x1, m, r;
        boolean done, follow, dyn;
        int trap = -1;
        float boom = Float.NaN;
    }

    /** 그림 조각 (스킬마다 쓰는 칸이 다르다) */
    static final class Part {
        float t0, x, y, jit, fall, x0, x1, fly, vx, vy, s, dx, r, ph, sp;
        float ax, ay, bx, by;
        float trig = Float.NaN;
        float[] jag;
    }

    /** 시전된 스킬 하나 */
    static final class Fx {
        String fx = "nova", shape = "";
        int c = 0xffffffff, c2 = 0xffffffff, n = 1, dir = 1;
        float mult = 1, x, tx, hand = 11, reach = 60, t, dur = 0.5f;
        boolean follow, boss;
        final List<Hit> hits = new ArrayList<>();
        final List<Part> parts = new ArrayList<>();
        // 소환수 · 구름
        float sx, sy, cx, cy, home;
        int face;
        float lastTarget = Float.NaN;
        /** 시전한 쪽 (보스전 파티원이면 그 파티원) */
        Object owner;

        Hit add(float at, float x0, float x1, float m) {
            Hit h = new Hit();
            h.at = at;
            h.x0 = Math.min(x0, x1);
            h.x1 = Math.max(x0, x1);
            h.m = m;
            hits.add(h);
            return h;
        }
    }

    /** 원거리 기본 공격 한 발 */
    static final class Shot {
        String kind = "arrow";
        float x, y, vx, vy, t, life, wob;
        int dir = 1, color = 0xffffffff, glow;
        boolean boss, dead;
        float[] roll;
    }

    /** 맞은 자리 빛 (투사체 · 총구) */
    static final class HitFx {
        String kind;
        float x, y, t, life;
        int color;
    }

    private static final java.util.Set<String> SKY_PILLAR = set("holy", "bolt");
    private static final java.util.Set<String> FLYING = set("hawk", "spirit", "drone", "phoenix");
    private static final java.util.Set<String> SHOOTER = set("turret", "drone");

    private static java.util.Set<String> set(String... s) {
        return new java.util.HashSet<>(java.util.Arrays.asList(s));
    }

    /* ── 시전 ─────────────────────────────── */

    /**
     * 자동 시전 스킬 하나를 만든다. x = 용사 x, dir = 바라보는 쪽, tx = 목표 x(NaN 이면 near[0]), near = 가까운 적 x 목록, hand = 손 높이
     */
    static Fx castFx(Auto a, float x, int dir, float tx, float[] near, float hand, boolean boss) {
        int n = Math.max(1, a.n);
        if (dir == 0) dir = 1;
        float[] nr = near != null && near.length > 0 ? near.clone() : new float[]{Float.isNaN(tx) ? x + dir * 30 : tx};
        float target = Float.isNaN(tx) ? nr[0] : tx;
        Fx fx = new Fx();
        fx.fx = a.fx;
        fx.shape = a.shape;
        fx.c = a.color;
        fx.c2 = a.color2;
        fx.n = n;
        fx.mult = a.mult;
        fx.x = x;
        fx.dir = dir;
        fx.tx = target;
        fx.hand = hand;
        fx.reach = a.reach > 0 ? a.reach : 60;
        fx.boss = boss;
        switch (a.fx) {
            case "slash": {
                for (int i = 0; i < n; i++) {
                    float t0 = i * 0.12f;
                    Part p = new Part();
                    p.t0 = t0;
                    p.y = hand - 3 + (i % 2) * 5;
                    fx.parts.add(p);
                    fx.add(t0 + 0.06f, x + dir * 4, x + dir * 46, fx.mult / n);
                }
                fx.dur = (n - 1) * 0.12f + 0.34f;
                break;
            }
            case "whirl": {
                fx.follow = true;
                for (int i = 0; i < n; i++) fx.add(0.3f * i + 0.15f, x - 22, x + 22, fx.mult / n).follow = true;
                fx.dur = 0.3f * n + 0.12f;
                break;
            }
            case "beam": {
                for (int i = 0; i < n; i++) {
                    Part p = new Part();
                    p.t0 = i * 0.1f;
                    p.jit = n > 1 ? R(-1.5f, 1.5f) : 0;
                    fx.parts.add(p);
                    fx.add(i * 0.1f + 0.02f, x + dir * 6, x + dir * fx.reach, fx.mult / n);
                }
                fx.dur = (n - 1) * 0.1f + 0.22f;
                break;
            }
            case "pillar": {
                for (int i = 0; i < n; i++) {
                    float px = nr[i % nr.length] + (i >= nr.length ? (i % 2 == 1 ? 9 : -9) : 0);
                    float t0 = i * 0.12f;
                    Part p = new Part();
                    p.t0 = t0;
                    p.x = px;
                    p.jag = new float[8];
                    for (int k = 0; k < 8; k++) p.jag[k] = R(-2, 2);
                    fx.parts.add(p);
                    fx.add(t0 + 0.14f, px - 7, px + 7, fx.mult * (n > 1 ? 0.6f : 1));
                }
                fx.dur = (n - 1) * 0.12f + 0.5f;
                break;
            }
            case "rain": {
                for (int j = 0; j < n; j++) {
                    float t0 = n > 1 ? (0.55f * j) / (n - 1) : 0;
                    float xj = target + (n > 1 ? R(-14, 14) : 0);
                    Part p = new Part();
                    p.t0 = t0;
                    p.x = xj;
                    p.fall = 0.3f;
                    fx.parts.add(p);
                    fx.add(t0 + 0.3f, xj - 5, xj + 5, fx.mult * (n > 1 ? 0.45f : 1));
                }
                fx.dur = (n > 1 ? 0.55f : 0) + 0.3f + 0.25f;
                break;
            }
            case "orb": {
                float end = 0;
                for (int i = 0; i < n; i++) {
                    float t0 = i * 0.15f;
                    float x0 = x + dir * 6;
                    float x1 = nr[i % nr.length];
                    float fly = clamp(Math.abs(x1 - x0) / 100f, 0.12f, 0.7f);
                    Part p = new Part();
                    p.t0 = t0;
                    p.x0 = x0;
                    p.x1 = x1;
                    p.fly = fly;
                    fx.parts.add(p);
                    fx.add(t0 + fly, x1 - 14, x1 + 14, fx.mult / n).boom = x1;
                    end = Math.max(end, t0 + fly + 0.35f);
                }
                fx.dur = end;
                break;
            }
            case "nova": {
                fx.add(0.15f, x - 30, x + 30, fx.mult);
                fx.dur = 0.5f;
                break;
            }
            case "quake": {
                fx.add(0.12f, x - 46, x + 46, fx.mult);
                for (int i = 0; i < 10; i++) {
                    Part p = new Part();
                    p.x = x + R(-10, 10);
                    p.y = 1;
                    p.vx = R(-45, 45);
                    p.vy = R(40, 95);
                    p.s = RND.nextFloat() < 0.4f ? 2 : 1;
                    fx.parts.add(p);
                }
                fx.dur = 0.6f;
                break;
            }
            case "chain": {
                List<float[]> nodes = new ArrayList<>();
                nodes.add(new float[]{x + dir * 6, hand});
                int targets = Math.min(n, nr.length);
                // 보스전처럼 목표가 하나면 그 몸 위를 n번 튄다
                int hops = boss ? n : targets;
                for (int k = 0; k < hops; k++) {
                    float bx = nr[Math.min(k, targets - 1)] + (boss ? R(-5, 3) : 0);
                    nodes.add(new float[]{bx, boss ? R(5, 16) : 6});
                }
                for (int k = 1; k < nodes.size(); k++) {
                    float t0 = (k - 1) * 0.08f;
                    Part p = new Part();
                    p.t0 = t0;
                    p.ax = nodes.get(k - 1)[0];
                    p.ay = nodes.get(k - 1)[1];
                    p.bx = nodes.get(k)[0];
                    p.by = nodes.get(k)[1];
                    p.jag = new float[]{R(-3, 3), R(-3, 3), R(-3, 3)};
                    fx.parts.add(p);
                    if (!boss || k == 1) fx.add(t0 + 0.01f, p.bx - 3, p.bx + 3, fx.mult);
                }
                fx.dur = (nodes.size() - 2) * 0.08f + 0.3f;
                break;
            }
            case "bomb": {
                float end = 0;
                for (int j = 0; j < n; j++) {
                    float t0 = j * 0.15f;
                    float x1 = nr[j % nr.length] + (nr.length < n ? (j - (n - 1) / 2f) * 6 : 0);
                    float fly = "rocket".equals(fx.shape) ? 0.4f : 0.5f;
                    Part p = new Part();
                    p.t0 = t0;
                    p.x0 = x + dir * 6;
                    p.x1 = x1;
                    p.fly = fly;
                    fx.parts.add(p);
                    fx.add(t0 + fly, x1 - 16, x1 + 16, fx.mult / n).boom = x1;
                    end = Math.max(end, t0 + fly + 0.4f);
                }
                fx.dur = end;
                break;
            }
            case "summon": {
                boolean fly = FLYING.contains(fx.shape);
                fx.sx = x - dir * 8;
                fx.sy = fly ? 15 : 0;
                fx.cx = fx.sx;
                fx.cy = fx.sy;
                fx.home = fx.sx;
                float t0 = "mech".equals(fx.shape) ? 0.6f : 0.5f;
                for (int k = 0; k < 3; k++) {
                    Hit h = fx.add(t0 + k * 0.5f, 0, 0, fx.mult / 3);
                    h.dyn = true;
                    h.r = "mech".equals(fx.shape) ? 12 : 5;
                }
                fx.dur = 1.95f;
                break;
            }
            case "aura": {
                fx.follow = true;
                fx.add(0.2f, x - 22, x + 22, fx.mult / 2).follow = true;
                fx.add(0.65f, x - 22, x + 22, fx.mult / 2).follow = true;
                fx.dur = 1.0f;
                break;
            }
            case "cloud": {
                fx.cx = target;
                for (int k = 0; k < 4; k++) fx.add(0.3f + k * 0.5f, target - 15, target + 15, fx.mult / 4);
                for (int k = 0; k < 7; k++) {
                    Part p = new Part();
                    p.dx = R(-13, 13);
                    p.r = R(2.5f, 5);
                    p.ph = R(0, TAU);
                    p.sp = R(1.5f, 3);
                    fx.parts.add(p);
                }
                fx.dur = 2.1f;
                break;
            }
            case "trap": {
                float end = 0;
                for (int j = 0; j < n; j++) {
                    float t0 = j * 0.12f;
                    float x1 = nr[j % nr.length] + (nr.length < n ? (j - (n - 1) / 2f) * 10 : 0);
                    Part p = new Part();
                    p.t0 = t0;
                    p.x0 = x;
                    p.x1 = x1;
                    p.fly = 0.3f;
                    fx.parts.add(p);
                    Hit h = fx.add(0, x1 - 10, x1 + 10, fx.mult / n);
                    h.trap = j;
                    h.boom = x1;
                    end = Math.max(end, t0 + 1.4f + 0.4f);
                }
                fx.dur = end;
                break;
            }
            default:
                fx.add(0.1f, x - 20, x + 20, fx.mult);
                fx.dur = 0.4f;
        }
        return fx;
    }

    /** 한 프레임 진행: 정해진 때가 되면 w.hit 으로 피해를 알린다. 끝나면 false. followX = 따라갈 시전자 x (NaN 이면 없음) */
    static boolean stepFx(Fx fx, float dt, World w, float followX) {
        fx.t += dt;
        if (fx.follow && !Float.isNaN(followX)) fx.x = followX;
        for (Hit h : fx.hits) {
            if (h.done) continue;
            if (h.trap >= 0) {
                Part p = fx.parts.get(h.trap);
                boolean armed = fx.t >= p.t0 + p.fly + 0.15f;
                if (armed && (w.any(p.x1 - 6, p.x1 + 6) || fx.t >= p.t0 + 1.4f)) {
                    h.done = true;
                    p.trig = fx.t;
                    w.hit(h.x0, h.x1, h.m, fx);
                    if ("bomb".equals(fx.shape)) w.burst(p.x1, 4, fx.c, 10);
                }
                continue;
            }
            if (fx.t < h.at) continue;
            h.done = true;
            if (h.dyn) {
                float[] nr = w.near(fx.cx, fx.reach);
                float tx = nr.length > 0 ? nr[0] : fx.cx + fx.dir * 10;
                fx.lastTarget = tx;
                w.hit(tx - h.r, tx + h.r, h.m, fx);
                continue;
            }
            if (h.follow) {
                float d = fx.x - (h.x0 + h.x1) / 2;
                h.x0 += d;
                h.x1 += d;
            }
            w.hit(h.x0, h.x1, h.m, fx);
            if (!Float.isNaN(h.boom)) w.burst(h.boom, 5, fx.c, "bomb".equals(fx.fx) ? 12 : 6);
        }
        if ("quake".equals(fx.fx)) {
            for (Part r : fx.parts) {
                r.vy -= 300 * dt;
                r.x += r.vx * dt;
                r.y = Math.max(0, r.y + r.vy * dt);
            }
        }
        if ("summon".equals(fx.fx)) stepSummon(fx, w);
        return fx.t < fx.dur;
    }

    private static Hit nextHit(Fx fx) {
        for (Hit h : fx.hits) if (!h.done) return h;
        return null;
    }

    private static Hit lastDone(Fx fx) {
        for (int i = fx.hits.size() - 1; i >= 0; i--) if (fx.hits.get(i).done) return fx.hits.get(i);
        return null;
    }

    /** 소환수: 공격 때마다 목표에게 달려들었다 돌아온다 (포탑 · 드론은 제자리에서 쏜다) */
    private static void stepSummon(Fx fx, World w) {
        float t = fx.t;
        boolean ranged = SHOOTER.contains(fx.shape);
        boolean fly = FLYING.contains(fx.shape);
        Hit next = nextHit(fx);
        Hit prev = lastDone(fx);
        if (ranged) {
            fx.cx = fx.sx;
            fx.cy = fx.sy + (fly ? (float) Math.sin(t * 6) * 1.5f : 0);
            return;
        }
        float lead = 0.18f;
        if (next != null && t >= next.at - lead) {
            float[] nr = w.near(fx.cx, fx.reach);
            float tgt = nr.length > 0 ? nr[0] : fx.home + fx.dir * 14;
            float u = clamp((t - (next.at - lead)) / lead, 0, 1);
            int s = sign(tgt - fx.home);
            float stop = tgt - (s != 0 ? s : fx.dir) * 4;
            fx.cx = fx.home + (stop - fx.home) * u;
            fx.face = s != 0 ? s : fx.dir;
        } else if (prev != null && t < prev.at + 0.25f) {
            float from;
            if (!Float.isNaN(fx.lastTarget)) {
                int s = sign(fx.lastTarget - fx.home);
                from = fx.lastTarget - (s != 0 ? s : fx.dir) * 4;
            } else {
                from = fx.home;
            }
            float u = clamp((t - prev.at) / 0.25f, 0, 1);
            fx.cx = from + (fx.home - from) * u;
        } else {
            fx.cx = fx.home;
        }
        fx.cy = fx.sy + (fly ? (float) Math.sin(t * 7) * 2 : 0);
    }

    /* ── 그리기 ─────────────────────────────── */

    static void drawFx(Fx fx, Painter g) {
        switch (fx.fx) {
            case "slash": drawSlash(fx, g); break;
            case "whirl": drawWhirl(fx, g); break;
            case "beam": drawBeam(fx, g); break;
            case "pillar": drawPillar(fx, g); break;
            case "rain": drawRain(fx, g); break;
            case "orb": drawOrb(fx, g); break;
            case "quake": drawQuake(fx, g); break;
            case "chain": drawChain(fx, g); break;
            case "bomb": drawBomb(fx, g); break;
            case "summon": drawSummon(fx, g); break;
            case "aura": drawAura(fx, g); break;
            case "cloud": drawCloud(fx, g); break;
            case "trap": drawTrap(fx, g); break;
            default: drawNova(fx, g);
        }
    }

    private static void drawSlash(Fx fx, Painter g) {
        int dir = fx.dir;
        int c = fx.c, c2 = fx.c2;
        for (Part p : fx.parts) {
            float u = (fx.t - p.t0) / 0.34f;
            if (u < 0 || u > 1) continue;
            float a = 1 - u * 0.75f;
            float cx = fx.x + dir * (6 + 40 * u);
            float cy = p.y + 2;
            if ("cross".equals(fx.shape)) {
                g.line(cx - 4, cy - 4, cx + 4, cy + 4, c, a);
                g.line(cx - 4, cy + 4, cx + 4, cy - 4, c, a);
                g.px(cx - 1, cy - 1, 2, 2, c2, a);
                g.glow(cx, cy, 11, c, 0.55f * a);
                continue;
            }
            boolean big = "reaper".equals(fx.shape);
            float r = big ? 9 : 7;
            int steps = big ? 6 : 5;
            for (int k = -steps; k <= steps; k++) {
                double th = k * (big ? 0.25 : 0.27);
                float ox = (float) Math.cos(th);
                float oy = (float) Math.sin(th);
                g.px(cx + dir * ox * r, cy + oy * r, 1, 1, c, a);
                if (big) g.px(cx + dir * ox * (r - 1), cy + oy * (r - 1), 1, 1, c, a * 0.8f);
                if (Math.abs(k) <= steps - 2) g.px(cx + dir * ox * (r - 2), cy + oy * (r - 2), 1, 1, c2, a);
            }
            if (big) {
                for (int j = 1; j <= 2; j++) {
                    g.ring(cx - dir * 4 * j, cy, r - 1, r - 1, c, a * 0.25f, dir > 0 ? -1.2f : PI - 1.2f, dir > 0 ? 1.2f : PI + 1.2f);
                }
            }
            if ("holy".equals(fx.shape)) {
                g.px(cx + dir * 2, cy + 5, 1, 3, c2, a);
                g.px(cx + dir, cy + 6, 3, 1, c2, a);
            }
            g.glow(cx + dir * 3, cy, big ? 13 : 11, c, 0.55f * a);
        }
    }

    private static void drawWhirl(Fx fx, Painter g) {
        int c = fx.c, c2 = fx.c2;
        float span = 0.3f * fx.n;
        float a = fx.t < 0.08f ? fx.t / 0.08f : fx.t > span ? fade((fx.t - span) / 0.12f) : 1;
        float cx = fx.x;
        float cy = 9;
        g.ring(cx, cy, 15, 5, c, 0.3f * a);
        float phi = (fx.t / 0.3f) * TAU * fx.dir;
        for (float off : new float[]{0, PI}) {
            for (int j = 0; j < 7; j++) {
                float ang = phi + off - j * 0.22f * fx.dir;
                g.px(cx + (float) Math.cos(ang) * 15, cy + (float) Math.sin(ang) * 5, j < 2 ? 2 : 1, 1, j < 2 ? c2 : c, a * (1 - j / 8f));
            }
            g.glow(cx + (float) Math.cos(phi + off) * 15, cy + (float) Math.sin(phi + off) * 5, 6, c2, 0.6f * a);
        }
        if ("storm".equals(fx.shape)) {
            for (int k = 0; k < 10; k++) {
                float ang = phi * 1.4f + k * 0.63f;
                float r = 6 + k * 1.2f;
                g.px(cx + (float) Math.cos(ang) * r, 3 + k * 1.8f, 2, 1, k % 2 == 1 ? c2 : c, a * 0.7f);
            }
        } else if ("blood".equals(fx.shape)) {
            for (int k = 0; k < 4; k++) g.px(cx + R(-16, 16), R(2, 14), 1, 1, 0xffff4d4d, a * 0.8f);
        } else {
            for (int k = 0; k < 2; k++) g.px(cx + R(-15, 15), R(4, 13), 1, 1, 0xffffffff, a);
        }
        g.glow(cx, cy, 18, c, 0.4f * a);
    }

    private static int beamW(String shape) {
        switch (shape) {
            case "lance": case "wave": return 3;
            case "cut": case "snipe": return 1;
            case "flame": case "plasma": return 4;
            default: return 2;
        }
    }

    private static void drawBeam(Fx fx, Painter g) {
        int dir = fx.dir;
        int c = fx.c, c2 = fx.c2;
        for (Part p : fx.parts) {
            float u = (fx.t - p.t0) / 0.2f;
            if (u < 0 || u > 1) continue;
            float a = fade(u);
            float x0 = fx.x + dir * 7;
            float x1 = fx.x + dir * fx.reach;
            float y = fx.hand + p.jit;
            if ("burst".equals(fx.shape)) {
                float sx = x0 + dir * fx.reach * u;
                g.line(sx - dir * 7, y, sx, y, c, 0.9f);
                g.px(sx, y, 1, 1, c2, 1);
                g.glow(sx, y, 4, c, 0.6f);
                if (u < 0.35f) g.glow(x0, y, 6, c2, 0.8f * (1 - u / 0.35f));
                continue;
            }
            if ("wave".equals(fx.shape)) {
                for (int xx = 0; xx <= fx.reach - 7; xx += 1) {
                    float wy = y + (float) Math.sin(xx * 0.35f - fx.t * 30) * 2;
                    g.px(x0 + dir * xx, wy, 1, 2, c, a * 0.85f);
                    if (xx % 3 == 0) g.px(x0 + dir * xx, wy + 1, 1, 1, c2, a);
                }
                g.glow(x1, y, 9, c, 0.5f * a);
                continue;
            }
            int w = beamW(fx.shape);
            float half = (w - 1) / 2f;
            for (float d = -half; d <= half; d += 1) g.line(x0, y + d, x1, y + d, c, a * (Math.abs(d) > 1 ? 0.45f : 0.8f));
            g.line(x0, y, x1, y, c2, a);
            if ("lance".equals(fx.shape)) {
                g.px(x1, y - 2, 1, 5, c2, a);
                g.px(x1 + dir, y - 1, 1, 3, c, a);
                g.px(x1 + dir * 2, y, 1, 1, c, a);
            }
            if ("flame".equals(fx.shape)) {
                for (int k = 0; k < 6; k++) g.disc(x0 + dir * R(4, fx.reach - 4), y + R(-2, 2), R(1, 2.5f), RND.nextFloat() < 0.5f ? c : c2, a * 0.6f);
            }
            if ("plasma".equals(fx.shape)) for (float xx = 10; xx < fx.reach; xx += 12) g.ring(x0 + dir * xx, y, 2, 3, c2, a * 0.7f);
            if ("cut".equals(fx.shape)) g.glow((x0 + x1) / 2, y, 20, c2, 0.5f * a);
            for (float xx = 10; xx < fx.reach; xx += 16) g.glow(x0 + dir * xx, y, 7, c, 0.35f * a);
            g.glow(x0, y, 9, c, 0.7f * a);
        }
    }

    private static void drawPillar(Fx fx, Painter g) {
        int c = fx.c, c2 = fx.c2;
        float top = g.H() + 2;
        for (Part p : fx.parts) {
            float u = (fx.t - p.t0) / 0.5f;
            if (u < 0 || u > 1) continue;
            float a = u < 0.3f ? 1 : fade((u - 0.3f) / 0.7f);
            float x = p.x;
            if (SKY_PILLAR.contains(fx.shape)) {
                float grow = clamp(u / 0.15f, 0, 1);
                float y0 = top - top * grow;
                if ("bolt".equals(fx.shape)) {
                    float px0 = x;
                    float py0 = top;
                    float seg = top / p.jag.length;
                    for (int k = 1; k <= p.jag.length; k++) {
                        float ny = Math.max(y0, top - seg * k);
                        float nx = x + (k == p.jag.length ? 0 : p.jag[k - 1]);
                        g.line(px0, py0, nx, ny, c, a);
                        g.line(px0 + 1, py0, nx + 1, ny, c2, a);
                        px0 = nx;
                        py0 = ny;
                        if (ny <= y0) break;
                    }
                } else {
                    g.px(x - 2, y0, 5, top - y0, c, a * 0.55f);
                    g.px(x - 1, y0, 3, top - y0, c2, a * 0.8f);
                    g.px(x - 4, y0, 1, top - y0, c, a * 0.25f);
                    g.px(x + 4, y0, 1, top - y0, c, a * 0.25f);
                }
                g.glow(x, 2, 15, c, 0.75f * a);
                g.glow(x, top / 2, 10, c, 0.35f * a);
                if (grow >= 1) g.ring(x, 1, 4 + 8 * u, 2 + 2 * u, c2, a * 0.8f);
                continue;
            }
            if ("mark".equals(fx.shape)) {
                float r = u < 0.3f ? 10 - 5 * (u / 0.3f) : 5;
                g.ring(x, 7, r, r, c, a);
                g.line(x - r - 2, 7, x - r + 2, 7, c, a);
                g.line(x + r - 2, 7, x + r + 2, 7, c, a);
                g.line(x, 7 - r - 2, x, 7 - r + 2, c, a);
                g.line(x, 7 + r - 2, x, 7 + r + 2, c, a);
                if (u > 0.28f) {
                    float v = (u - 0.28f) / 0.72f;
                    g.disc(x, 7, 2 + 7 * v, c2, (1 - v) * 0.8f);
                    g.glow(x, 7, 16, c, (1 - v) * 0.8f);
                }
                continue;
            }
            int hgt = Math.round(Math.min(1, u / 0.18f) * ("bone".equals(fx.shape) ? 14 : "ice".equals(fx.shape) ? 22 : 28));
            if ("flame".equals(fx.shape)) {
                g.px(x - 2, 0, 5, hgt, c, a);
                g.px(x - 1, 0, 3, Math.max(1, hgt - 3), c2, a);
                g.px(x - 1 + (((int) Math.floor(fx.t * 20)) % 2), hgt, 2, 2, c2, a);
                g.glow(x, hgt / 2f, 12, c, 0.6f * a);
            } else if ("ice".equals(fx.shape)) {
                for (int j = 0; j < hgt; j++) {
                    int w = Math.max(1, Math.round(6 * (1 - j / (float) (hgt + 1))));
                    g.px(x - (float) Math.floor(w / 2f), j, w, 1, c, a);
                }
                g.px(x, 2, 1, Math.max(1, hgt - 5), c2, a * 0.8f);
                g.glow(x, hgt / 2f, 12, c, 0.5f * a);
            } else {
                for (int ox : new int[]{-4, 0, 4}) {
                    int hh = Math.round(hgt * (ox != 0 ? 0.75f : 1));
                    for (int j = 0; j < hh; j++) g.px(x + ox - (j < hh - 2 ? 1 : 0), j, j < hh - 2 ? 3 : 1, 1, c, a);
                    g.px(x + ox, hh, 1, 1, c2, a);
                }
                g.glow(x, 6, 10, c, 0.35f * a);
            }
        }
    }

    private static void drawRain(Fx fx, Painter g) {
        int c = fx.c, c2 = fx.c2;
        float top = g.H() + 4;
        for (Part p : fx.parts) {
            float u = (fx.t - p.t0) / p.fall;
            if (u < 0) continue;
            if (u < 1) {
                float y = top - top * u;
                float x = p.x + (1 - u) * 6 * fx.dir;
                switch (fx.shape) {
                    case "blade":
                        g.px(x, y, 1, 5, 0xffeef3fa, 1); g.px(x - 1, y + 5, 3, 1, c, 1); g.px(x, y + 6, 1, 1, c2, 1); g.glow(x, y + 2, 5, c, 0.4f);
                        break;
                    case "fire":
                        g.px(x, y, 1, 5, c, 1); g.px(x, y, 2, 2, c2, 1); g.glow(x, y + 1, 6, c, 0.6f);
                        break;
                    case "light":
                        g.px(x, y, 1, 6, c2, 1); g.glow(x, y + 1, 5, c, 0.7f);
                        break;
                    case "shell":
                        g.px(x, y + 3, 1, 3, 0xff9aa3b2, 0.3f); g.disc(x, y, 1.5f, 0xff3a3f4a, 1);
                        g.px(x, y + 2, 1, 1, c2, ((int) Math.floor(fx.t * 20)) % 2 == 1 ? 1 : 0.4f); g.glow(x, y + 2, 4, c2, 0.6f);
                        break;
                    case "shard":
                        g.px(x, y, 1, 4, c, 1); g.px(x - 1, y + 2, 3, 1, c2, 0.9f); g.glow(x, y + 2, 4, c, 0.4f);
                        break;
                    case "meteor":
                        g.line(x, y, x - 6 * fx.dir, y + 9, c, 0.6f);
                        g.disc(x, y, 2.5f, c, 1);
                        g.disc(x, y, 1.2f, c2, 1);
                        g.glow(x, y, 10, c, 0.8f);
                        break;
                    default:
                        g.px(x, y + 5, 1, 4, c, 0.3f); g.px(x, y, 1, 4, 0xffd8c9a8, 1); g.px(x - 1, y, 3, 1, c2, 1); g.px(x, y + 4, 1, 1, c, 1);
                        g.glow(x, y + 1, 5, c2, 0.5f);
                }
                continue;
            }
            float v = (fx.t - p.t0 - p.fall) / 0.25f;
            if (v > 1) continue;
            boolean big = "meteor".equals(fx.shape) || "shell".equals(fx.shape);
            g.ring(p.x, 1, (big ? 4 : 2) + (big ? 9 : 6) * v, 1 + 2 * v, c, fade(v));
            g.glow(p.x, 2, big ? 12 : 7, c, 0.6f * fade(v));
        }
    }

    private static void drawOrb(Fx fx, Painter g) {
        int c = fx.c, c2 = fx.c2;
        for (Part p : fx.parts) {
            float u = (fx.t - p.t0) / p.fly;
            if (u < 0) continue;
            if (u < 1) {
                float ox = p.x0 + (p.x1 - p.x0) * u;
                float oy = fx.hand + (float) Math.sin(u * Math.PI) * 4;
                int s = sign(p.x1 - p.x0);
                int back = s != 0 ? s : 1;
                g.px(ox - back * 3, oy, 1, 1, c, 0.45f);
                g.px(ox - back * 5, oy, 1, 1, c, 0.2f);
                int core = "dark".equals(fx.shape) ? 0xff1a1030 : c2;
                g.disc(ox, oy, 2, c, 1);
                g.px(ox, oy, 1, 1, core, 1);
                if ("spirit".equals(fx.shape) || "ice".equals(fx.shape)) g.px(ox + R(-3, 3), oy + R(-3, 3), 1, 1, c2, 0.9f);
                g.glow(ox, oy, 9, c, 0.75f);
                continue;
            }
            float v = (fx.t - p.t0 - p.fly) / 0.35f;
            if (v > 1) continue;
            g.ring(p.x1, 6, 3 + 12 * v, 2 + 6 * v, c, fade(v));
            g.disc(p.x1, 6, 6 * (1 - v), c2, 0.8f * fade(v));
            g.glow(p.x1, 6, 18 - 6 * v, c, 0.8f * fade(v));
        }
    }

    private static void drawNova(Fx fx, Painter g) {
        int c = fx.c, c2 = fx.c2;
        float u = clamp(fx.t / 0.45f, 0, 1);
        float a = fade(u);
        float r = 4 + 28 * u;
        float cy = 6;
        g.ring(fx.x, cy, r, r * 0.35f + 1, c, a);
        g.ring(fx.x, cy, r - 1, r * 0.35f, c, a * 0.7f);
        g.ring(fx.x, cy, r * 0.7f, r * 0.25f + 1, c2, a * 0.6f);
        if ("fire".equals(fx.shape)) {
            for (int k = 0; k < 8; k++) {
                float ang = R(0, PI);
                g.px(fx.x + (float) Math.cos(ang) * r, cy + (float) Math.sin(ang) * (r * 0.35f + 1) + 1, 1, 2, c2, a);
            }
        }
        if ("frost".equals(fx.shape)) {
            for (int k = 0; k < 6; k++) {
                float ang = R(0, TAU);
                g.px(fx.x + (float) Math.cos(ang) * r, cy + (float) Math.sin(ang) * r * 0.35f, 1, 1, 0xffffffff, a);
            }
        }
        if ("holy".equals(fx.shape)) for (float ox : new float[]{-r * 0.6f, 0, r * 0.6f}) g.px(fx.x + ox, cy, 1, 8, c2, a * 0.6f);
        if ("dark".equals(fx.shape)) g.disc(fx.x, cy + 2, 4 * a, 0xff1a1030, a * 0.7f);
        g.glow(fx.x, 8, 12 + 14 * u, c, 0.55f * a);
    }

    private static void drawQuake(Fx fx, Painter g) {
        int c = fx.c, c2 = fx.c2;
        float u = clamp(fx.t / 0.45f, 0, 1);
        float a = fade(u);
        for (int d : new int[]{-1, 1}) {
            float front = fx.x + d * 46 * u;
            for (int j = 0; j < 7; j++) g.px(front - d * j * 0.6f, j, 2, 1, j < 2 ? c2 : c, a * (1 - j / 8f));
            g.line(fx.x, 0, front, 0, c, a * 0.6f);
        }
        if ("blast".equals(fx.shape)) g.ring(fx.x, 0, 6 + 30 * u, 4 + 14 * u, c, a, 0, PI);
        for (Part r : fx.parts) g.px(r.x, r.y, r.s, r.s, r.s > 1 ? 0xff8a6a4a : c, fade(fx.t / 0.6f));
        g.glow(fx.x, 2, 18, c, 0.6f * a);
        g.glow(fx.x, 2, 8, c2, 0.5f * a);
    }

    private static void drawChain(Fx fx, Painter g) {
        int c = fx.c, c2 = fx.c2;
        for (Part p : fx.parts) {
            float u = (fx.t - p.t0) / 0.3f;
            if (u < 0 || u > 1) continue;
            float a = fade(u);
            if ("ricochet".equals(fx.shape)) {
                g.line(p.ax, p.ay, p.bx, p.by, c2, a);
                g.px(p.bx, p.by, 1, 1, 0xffffffff, a);
                g.glow(p.bx, p.by, 6, c, 0.7f * a);
                continue;
            }
            float[] xs = new float[5];
            float[] ys = new float[5];
            xs[0] = p.ax;
            ys[0] = p.ay;
            for (int k = 1; k <= 3; k++) {
                float f = k / 4f;
                xs[k] = p.ax + (p.bx - p.ax) * f;
                ys[k] = p.ay + (p.by - p.ay) * f + p.jag[k - 1];
            }
            xs[4] = p.bx;
            ys[4] = p.by;
            for (int k = 1; k < 5; k++) {
                g.line(xs[k - 1], ys[k - 1] + 1, xs[k], ys[k] + 1, c, a * 0.7f);
                g.line(xs[k - 1], ys[k - 1], xs[k], ys[k], c2, a);
            }
            g.glow(p.bx, p.by, 8, c, 0.8f * a);
            g.glow(p.ax, p.ay, 5, c, 0.5f * a);
        }
    }

    private static void drawBomb(Fx fx, Painter g) {
        int c = fx.c, c2 = fx.c2;
        for (Part p : fx.parts) {
            float u = (fx.t - p.t0) / p.fly;
            if (u < 0) continue;
            if (u < 1) {
                float arc = "rocket".equals(fx.shape) ? 8 : 22;
                float bx = p.x0 + (p.x1 - p.x0) * u;
                float by = fx.hand * (1 - u) + 2 * u + arc * u * (1 - u);
                int s = sign(p.x1 - p.x0);
                int back = s != 0 ? s : 1;
                switch (fx.shape) {
                    case "rocket":
                        g.line(bx - back * 4, by, bx, by, c, 1);
                        g.px(bx - back * 5, by, 1, 1, c2, 1);
                        g.px(bx - back * 7, by, 2, 1, 0xffff7a3d, 0.7f);
                        g.glow(bx - back * 5, by, 5, 0xffff9f43, 0.7f);
                        break;
                    case "flare":
                        g.disc(bx, by, 1.5f, c2, 1); g.px(bx - back * 2, by - 1, 1, 1, c, 0.6f); g.glow(bx, by, 7, c, 0.8f);
                        break;
                    case "grenade":
                        g.disc(bx, by, 1.5f, c, 1); g.px(bx, by + 2, 1, 1, c2, 1); g.glow(bx, by + 2, 4, c2, 0.7f);
                        break;
                    case "arrow":
                        g.line(bx - back * 5, by, bx, by, 0xffd8c9a8, 1); g.px(bx, by, 1, 1, c, 1); g.glow(bx, by, 5, c, 0.8f);
                        break;
                    default:
                        g.px(bx - back * 3, by + 1, 2, 1, 0xff9aa3b2, 0.35f);
                        g.disc(bx, by, 1.8f, 0xff4a4f5a, 1);
                        g.px(bx, by + 2, 1, 1, c2, ((int) Math.floor(fx.t * 20)) % 2 == 1 ? 1 : 0.3f);
                        g.glow(bx, by + 2, 5, c2, 0.65f);
                }
                continue;
            }
            float v = (fx.t - p.t0 - p.fly) / 0.4f;
            if (v > 1) continue;
            g.disc(p.x1, 4, 3 + 9 * v, c, 0.75f * fade(v));
            g.disc(p.x1, 4, 2 + 5 * v, c2, fade(v));
            g.ring(p.x1, 4, 6 + 12 * v, 4 + 8 * v, c, 0.7f * fade(v));
            g.glow(p.x1, 6, 22, c, 0.9f * fade(v));
        }
    }

    private static void drawSummon(Fx fx, Painter g) {
        int c = fx.c, c2 = fx.c2;
        float t = fx.t;
        float a = t < 0.15f ? t / 0.15f : t > fx.dur - 0.2f ? fade((t - (fx.dur - 0.2f)) / 0.2f) : 1;
        float x = fx.cx;
        float y = fx.cy;
        int f = fx.face != 0 ? fx.face : fx.dir;
        int flap = ((int) Math.floor(t * 10)) % 2;
        switch (fx.shape) {
            case "wolf":
                g.px(x - 4, y + 2, 8, 3, c, a);
                g.px(x + f * 3 - 1, y + 4, 3, 3, c, a);
                g.px(x + f * 4, y + 7, 1, 1, c, a);
                g.px(x + f * 5, y + 5, 1, 1, 0xff2a2633, a);
                g.px(x + f * 4, y + 5, 1, 1, c2, a);
                g.px(x - f * 5, y + 4, 2, 1, c, a);
                g.px(x - 3, y, 1, 2, c, a);
                g.px(x + 2 - flap, y, 1, 2, c, a);
                g.glow(x, y + 3, 10, c, 0.45f * a);
                break;
            case "hawk":
                g.px(x - 1, y, 3, 2, c, a);
                g.px(x + f * 2, y + 1, 1, 1, c2, a);
                g.line(x - 1, y + 1, x - 5, y + (flap == 1 ? 4 : -2), c, a);
                g.line(x + 1, y + 1, x + 5, y + (flap == 1 ? 4 : -2), c, a);
                g.glow(x, y, 9, c, 0.45f * a);
                break;
            case "spirit":
                g.disc(x, y, 3, c, a);
                g.px(x - 1, y + 1, 1, 1, 0xff1a1a2e, a);
                g.px(x + 1, y + 1, 1, 1, 0xff1a1a2e, a);
                g.px(x + R(-5, 5), y + R(-5, 5), 1, 1, c2, a);
                g.glow(x, y, 11, c, 0.75f * a);
                break;
            case "turret":
                g.px(x - 3, 0, 7, 2, 0xff5a6270, a);
                g.px(x - 2, 2, 5, 3, c, a);
                g.px(x + f * 2, 3, 4, 1, 0xff3a3f4a, a);
                g.px(x, 5, 1, 1, c2, flap == 1 ? a : a * 0.4f);
                g.glow(x, 5, 5, c2, (flap == 1 ? 0.7f : 0.3f) * a);
                break;
            case "mech":
                g.px(x - 3, 0, 2, 4, 0xff6a7280, a);
                g.px(x + 1, 0, 2, 4, 0xff6a7280, a);
                g.px(x - 4, 4, 8, 6, c, a);
                g.px(x - 2, 10, 4, 3, c, a);
                g.px(x + f, 11, 1, 1, c2, a);
                g.px(x + f * 4, 5 + flap, 2, 3, 0xff8a929e, a);
                g.glow(x + f, 11, 6, c2, 0.6f * a);
                break;
            case "drone":
                g.px(x - 2, y, 5, 2, c, a);
                g.px(x - 4, y + 2, 2, 1, c2, flap == 1 ? a : a * 0.3f);
                g.px(x + 3, y + 2, 2, 1, c2, flap == 1 ? a * 0.3f : a);
                g.px(x, y - 1, 1, 1, 0xffff4d6d, a);
                g.glow(x, y, 6, c, 0.45f * a);
                break;
            case "phoenix":
                g.disc(x, y, 2, c, a);
                g.line(x - 1, y + 1, x - 6, y + (flap == 1 ? 5 : -2), c2, a);
                g.line(x + 1, y + 1, x + 6, y + (flap == 1 ? 5 : -2), c2, a);
                g.px(x + f * 2, y + 1, 1, 1, 0xffffffff, a);
                g.px(x - f * 4, y - 1, 2, 1, c, a * 0.6f);
                g.glow(x, y, 13, c, 0.8f * a);
                break;
            case "skull":
                g.px(x - 1, 7, 3, 3, c, a);
                g.px(x - 1, 8, 1, 1, 0xff1a1a2e, a);
                g.px(x + 1, 8, 1, 1, 0xff1a1a2e, a);
                g.px(x, 3, 1, 4, c, a);
                g.px(x - 1, 5, 3, 1, c, a);
                g.px(x - 1, 0, 1, 3, c, a);
                g.px(x + 1, 0, 1, 3, c, a);
                g.px(x + f * 2, 4 + flap, 1, 4, 0xffcfd6e0, a);
                g.glow(x, 6, 8, c2, 0.35f * a);
                break;
            default:
                g.disc(x, y + 3, 3, c, a);
                g.glow(x, y + 3, 9, c, 0.5f * a);
        }
        // 쏘는 소환수: 공격 순간 빛줄기
        if (SHOOTER.contains(fx.shape) && !Float.isNaN(fx.lastTarget)) {
            Hit last = lastDone(fx);
            if (last != null && t - last.at < 0.12f) {
                float sy = "turret".equals(fx.shape) ? 3 : y;
                g.line(x + f * 4, sy, fx.lastTarget, 6, c2, 1);
                g.glow(fx.lastTarget, 6, 6, c, 0.8f);
                g.glow(x + f * 4, sy, 4, c2, 0.8f);
            }
        }
        if (t < 0.2f) {
            g.ring(fx.sx, fx.sy + 4, 4 + 20 * t, 3 + 10 * t, c2, (0.2f - t) * 4);
            g.glow(fx.sx, fx.sy + 4, 14, c2, (0.2f - t) * 3);
        }
    }

    private static void drawAura(Fx fx, Painter g) {
        int c = fx.c, c2 = fx.c2;
        float t = fx.t;
        float a = t < 0.1f ? t / 0.1f : t > 0.8f ? fade((t - 0.8f) / 0.2f) : 1;
        float x = fx.x;
        g.ring(x, 0, 22, 16, c, 0.8f * a, 0, PI);
        g.ring(x, 0, 21, 15, c, 0.45f * a, 0, PI);
        for (int yy = 0; yy < 15; yy += 2) {
            float hw = 22 * (float) Math.sqrt(1 - Math.pow(yy / 16f, 2));
            g.px(x - hw, yy, hw * 2, 1, c, 0.1f * a);
        }
        for (Hit h : fx.hits) {
            float v = (t - h.at) / 0.3f;
            if (v >= 0 && v <= 1) g.ring(x, 0, 6 + 18 * v, 4 + 12 * v, c2, fade(v), 0, PI);
        }
        switch (fx.shape) {
            case "shield":
                for (int k = 0; k < 7; k++) {
                    float ang = 0.3f + k * 0.42f;
                    g.px(x + (float) Math.cos(ang) * 17, (float) Math.sin(ang) * 12, 2, 2, c2, 0.6f * a);
                }
                break;
            case "holy":
                for (int ox : new int[]{-12, -6, 0, 6, 12}) g.px(x + ox, 0, 1, 14 - Math.abs(ox) * 0.6f, c2, 0.4f * a);
                break;
            case "ice":
                for (int ox : new int[]{-22, -14, 14, 22}) {
                    g.px(x + ox, 0, 1, 5, c2, a);
                    g.px(x + ox - 1, 0, 3, 2, c, a);
                }
                break;
            case "vine":
                for (int xx = -22; xx <= 22; xx += 1) {
                    float vy = 1 + (float) Math.sin(xx * 0.6f + t * 6) * 1.2f;
                    g.px(x + xx, vy, 1, 1, c, a);
                    if ((xx + 22) % 5 == 0) g.px(x + xx, vy + 1, 1, 1, c2, a);
                }
                break;
            default:
                break;
        }
        g.glow(x, 8, 26, c, 0.45f * a);
    }

    private static void drawCloud(Fx fx, Painter g) {
        int c = fx.c, c2 = fx.c2;
        float t = fx.t;
        float a = t < 0.2f ? t / 0.2f : t > 1.8f ? fade((t - 1.8f) / 0.3f) : 1;
        float cx = fx.cx;
        g.px(cx - 15, 0, 30, 1, c, 0.55f * a);
        for (Part p : fx.parts) {
            float yy = 3 + (float) Math.sin(t * p.sp + p.ph) * 1.5f + p.r * 0.6f;
            float r = p.r * (0.9f + 0.1f * (float) Math.sin(t * 3 + p.ph));
            float ox = cx + p.dx + (float) Math.sin(t + p.ph);
            g.disc(ox, yy, r, c, 0.38f * a);
            g.disc(ox, yy + 1, r * 0.5f, c2, 0.18f * a);
        }
        if ("lava".equals(fx.shape) || "fire".equals(fx.shape)) {
            for (int k = 0; k < 3; k++) g.px(cx + R(-14, 14), R(0, 6), 1, 2, c2, a);
        }
        if ("curse".equals(fx.shape)) g.ring(cx, 4, 10 + (float) Math.sin(t * 4) * 2, 3, c2, 0.4f * a);
        g.glow(cx, 4, 18, c, 0.35f * a);
    }

    private static void drawTrap(Fx fx, Painter g) {
        int c = fx.c, c2 = fx.c2;
        for (Part p : fx.parts) {
            float u = (fx.t - p.t0) / p.fly;
            if (u < 0) continue;
            if (u < 1) {
                float bx = p.x0 + (p.x1 - p.x0) * u;
                float by = fx.hand * (1 - u) + 10 * u * (1 - u);
                g.px(bx - 1, by, 3, 2, c, 1);
                continue;
            }
            if (Float.isNaN(p.trig)) {
                float x = p.x1;
                if ("net".equals(fx.shape)) {
                    g.line(x - 3, 0, x + 3, 2, c, 0.9f);
                    g.line(x - 3, 2, x + 3, 0, c, 0.9f);
                } else if ("bomb".equals(fx.shape)) {
                    boolean on = ((int) Math.floor(fx.t * 8)) % 2 == 1;
                    g.disc(x, 1.5f, 1.5f, 0xff2a2a33, 1);
                    g.px(x, 3, 1, 1, on ? 0xffff4d6d : c2, 1);
                    g.glow(x, 3, 4, 0xffff4d6d, on ? 0.6f : 0.1f);
                } else {
                    g.px(x - 3, 0, 7, 1, 0xff6a6f7a, 1);
                    for (int ox : new int[]{-2, 0, 2}) g.px(x + ox, 1, 1, 1, c, 1);
                }
                continue;
            }
            float v = (fx.t - p.trig) / 0.4f;
            if (v > 1) continue;
            float x = p.x1;
            if ("bomb".equals(fx.shape)) {
                g.disc(x, 4, 3 + 8 * v, c, 0.75f * fade(v));
                g.disc(x, 4, 2 + 4 * v, c2, fade(v));
                g.glow(x, 5, 20, c, 0.9f * fade(v));
            } else if ("net".equals(fx.shape)) {
                float r = 4 + 8 * v;
                g.ring(x, 3, r, 2 + 3 * v, c, fade(v));
                g.line(x - r, 1, x + r, 6, c, fade(v));
                g.line(x - r, 6, x + r, 1, c, fade(v));
                g.glow(x, 3, 10, c2, 0.5f * fade(v));
            } else {
                for (int ox = -4; ox <= 4; ox += 2) g.px(x + ox, 0, 1, Math.round(6 * fade(v)) + 1, ox != 0 ? c : c2, fade(v));
                g.glow(x, 3, 10, c, 0.6f * fade(v));
            }
        }
    }

    /* ── 기본 공격 투사체 ─────────────────────────────── */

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
