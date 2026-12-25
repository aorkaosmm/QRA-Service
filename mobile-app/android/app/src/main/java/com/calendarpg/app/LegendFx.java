package com.calendarpg.app;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 전설 무기 고유 스킬: 동작표 재생기. Windows 필드(desktop/src/renderer/battle/skillfx.js 의 LG_DRAW)와 같은 식 · 같은 그림.
 * 동작표(desktop/src/core/legend-skills.js)는 field-sync.js 가 자동 시전 스킬과 함께 넘겨준다.
 * 줄 하나 = [종류, 이름, 숫자들...], 자리 = (u, o, y): u = 시전한 자리 0 → 목표 1, o = 앞으로 몇 도트, y = 높이 (o · y 는 크기 배율을 곱한다)
 */
final class LegendFx {
    private LegendFx() { }

    /** 용사가 화면 위로 나가지 않는 높이 */
    private static final float TOP = 25;
    private static final int FIRE = 0xffff7a2a;

    /** 줄 하나. 숫자는 JS 배열과 같은 번호로 읽는다 (n(2) = 세 번째 칸) */
    static final class Row {
        String kind = "", name = "";
        float[] v = new float[0];

        float n(int i) { return i - 2 < v.length ? v[i - 2] : 0; }

        static Row[] list(JSONArray a) {
            Row[] out = new Row[a == null ? 0 : a.length()];
            for (int i = 0; i < out.length; i++) {
                Row r = out[i] = new Row();
                JSONArray q = a.optJSONArray(i);
                if (q == null) continue;
                r.kind = q.optString(0, "");
                r.name = q.optString(1, "");
                r.v = new float[Math.max(0, q.length() - 2)];
                for (int k = 0; k < r.v.length; k++) r.v[k] = (float) q.optDouble(k + 2, 0);
            }
            return out;
        }
    }

    /** 스킬 하나의 자료 */
    static final class Seq {
        float T = 1, scale = 1, heal, artAngle;
        int vol = 1;
        /** 3단계 마무리에 하늘까지 솟는 빛기둥을 세우는지 */
        boolean pil = true;
        /** 직업 스킬: 용사는 제자리, 공격만 나간다 */
        boolean still;
        /** 총구 · 화살촉 자리 (앞으로 · 위로). 없으면 NaN = 손 */
        float tipX = Float.NaN, tipY;

        float tipX(float hand) { return Float.isNaN(tipX) ? hand : tipX; }
        float tipY(float hand) { return Float.isNaN(tipX) ? hand : tipY; }

        Row[] m, d, h;
        String look = "arcane", artKey = "", fxKind = "slow";
        float fxT, fxV, fxM;
        JSONArray artRows;
        JSONObject artPal;

        static Seq parse(JSONObject o) {
            JSONObject s = o.optJSONObject("seq");
            if (s == null) return null;
            Seq q = new Seq();
            q.T = (float) s.optDouble("T", 1);
            q.m = Row.list(s.optJSONArray("m"));
            q.d = Row.list(s.optJSONArray("d"));
            q.h = Row.list(s.optJSONArray("h"));
            if (q.m.length == 0 || q.h.length == 0) return null;
            q.scale = (float) o.optDouble("scale", 1);
            q.vol = o.optInt("vol", 1);
            q.heal = (float) o.optDouble("heal", 0);
            q.look = o.optString("look", q.look);
            q.pil = o.optBoolean("pil", true);
            q.still = o.optBoolean("still", false);
            JSONArray tip = o.optJSONArray("tip");
            if (tip != null && tip.length() == 2) { q.tipX = (float) tip.optDouble(0, 5); q.tipY = (float) tip.optDouble(1, 9); }
            JSONArray f = o.optJSONArray("fx");
            if (f != null) {
                q.fxKind = f.optString(0, q.fxKind);
                q.fxT = (float) f.optDouble(1, 0);
                q.fxV = (float) f.optDouble(2, 0);
                q.fxM = (float) f.optDouble(3, 0);
            }
            JSONObject art = o.optJSONObject("art");
            if (art != null) {
                q.artKey = o.optString("artKey", "");
                q.artRows = art.optJSONArray("rows");
                q.artPal = art.optJSONObject("palette");
            }
            // 무기 그림이 가리키는 각도 (item-art.js 의 WEAPON_ART_ANGLE)
            String cat = o.optString("cat", "sword");
            q.artAngle = "gun".equals(cat) ? 5 : "bow".equals(cat) ? 135 : 45;
            return q;
        }
    }

    /** 진행 상태 */
    static final class Run {
        Seq q;
        float x0, x1, b0, b1, S = 1;
        int hi;
        final ArrayList<float[]> pil = new ArrayList<>();
    }

    /** 어느 시각의 용사 자리 */
    private static final class Pos {
        float x, y, a;
        String pose;
        int face;
    }

    static void cast(SkillFx.Fx fx, SkillFx.World w) {
        float tx = SkillFx.aimX(fx, SkillFx.firstFoe(fx, w));
        Run r = new Run();
        r.q = fx.lg;
        r.S = fx.lg.scale;
        r.x0 = fx.x;
        r.x1 = fx.boss ? tx : SkillFx.inside(w, SkillFx.along(fx, tx, 16, fx.reach));
        float[] b = w.bounds();
        r.b0 = b[0];
        r.b1 = b[1];
        SkillFx.ent(fx, "lg", "", 0).lg = r;
    }

    private static float X(Run e, SkillFx.Fx fx, float u, float o) {
        return SkillFx.clamp(e.x0 + (e.x1 - e.x0) * u + fx.dir * o * e.S, e.b0 + 2, e.b1 - 2);
    }

    private static Pos hero(Run e, SkillFx.Fx fx, float t) {
        Row[] m = e.q.m;
        Row s = m[m.length - 1];
        for (Row q : m) if (t < q.n(3)) { s = q; break; }
        float v = SkillFx.clamp((t - s.n(2)) / Math.max(0.001f, s.n(3) - s.n(2)), 0, 1);
        int ease = (int) s.n(10);
        float u = ease == 1 ? SkillFx.easeOut(v) : ease == 2 ? SkillFx.easeIn(v) : v;
        Pos p = new Pos();
        p.face = s.n(12) == 2 ? (SkillFx.floor(t / 0.06f) % 2 != 0 ? -fx.dir : fx.dir) : (int) s.n(12) * fx.dir;
        p.x = SkillFx.lerp(X(e, fx, s.n(4), s.n(5)), X(e, fx, s.n(7), s.n(8)), u);
        p.y = Math.min(TOP, Math.max(0, SkillFx.lerp(s.n(6), s.n(9), u) + s.n(11) * SkillFx.hump(u)) * e.S);
        p.pose = s.kind;
        p.a = s.n(13);
        return p;
    }

    private static float win(float t, float a, float b) { return SkillFx.clamp(Math.min((t - a) / 0.08f, (b - t) / 0.12f), 0, 1); }

    static boolean step(Run e, float t, SkillFx.Fx fx, SkillFx.World w) {
        Seq s = e.q;
        // 직업 스킬은 용사가 제자리에서: 몸은 건드리지 않고, 손의 자리만 지금 용사를 따라간다
        if (s.still) e.x0 = fx.ox;
        float back = fx.boss && !s.still ? 0.3f : 0;
        if (t >= s.T + back) return false;
        Pos p = hero(e, fx, Math.min(t, s.T));
        if (s.still) fx.mv = null;
        else if (t > s.T) SkillFx.setMv(fx, SkillFx.lerp(p.x, e.x0, (t - s.T) / back), 0, SkillFx.floor(t * 14) % 2 != 0 ? "walk0" : "walk1", 1, p.x > e.x0 ? -1 : 1);
        else SkillFx.setMv(fx, p.x, p.y, p.pose, p.a, p.face);
        while (e.hi < s.h.length && t >= s.h[e.hi].n(2)) {
            Row h = s.h[e.hi++];
            boolean last = e.hi == s.h.length;
            float x = X(e, fx, h.n(3), h.n(4));
            float r = h.n(5) * e.S;
            String look = "theme".equals(h.kind) ? s.look : h.kind;
            List<SkillFx.St> E = last
                ? SkillFx.E(SkillFx.st(s.fxKind, s.fxT, s.fxV, fx.mult * s.fxM), SkillFx.PUSH(40, x))
                : Collections.<SkillFx.St>emptyList();
            w.hit(x - r, x + r, fx.mult * h.n(6), fx, E);
            if (last && s.heal > 0) w.heal(s.heal);
            SkillFx.boom(fx, look, x, 4 * e.S, r * (last ? 1 : 0.7f), last ? 0.55f : 0.35f);
            SkillFx.spray(fx, x, 2, Math.round((last ? 12 : 4) * e.S * e.S), last ? fx.c2 : fx.c, r * 3, 40 + 40 * e.S, 0.55f, 160, last && s.vol > 1 ? 2 : 1);
            w.shake(last ? 1 + s.vol : 1);
            if (!last) continue;
            // 레벨이 높을수록 볼륨이 커진다: 2단계 = 충격파, 3단계 = 빛기둥 + 여진
            if (s.vol >= 2) late(fx, "wind", 0.1f, x, r * 1.35f);
            if (s.vol >= 3) {
                late(fx, look, 0.16f, x - r * 0.85f, r * 0.6f);
                late(fx, look, 0.16f, x + r * 0.85f, r * 0.6f);
                if (s.pil) {
                    e.pil.add(new float[] {t, x, r});
                    e.pil.add(new float[] {t + 0.1f, x - r * 0.8f, r * 0.5f});
                    e.pil.add(new float[] {t + 0.1f, x + r * 0.8f, r * 0.5f});
                }
            } else if (s.vol == 2 && s.pil) e.pil.add(new float[] {t, x, r * 0.7f});
        }
        return true;
    }

    private static void late(SkillFx.Fx fx, String look, float t0, float x, float r) {
        SkillFx.Ent b = SkillFx.boom(fx, look, x, 3, r, 0.5f);
        b.t0 += t0;
    }

    static void draw(Run e, float t, SkillFx.Fx fx, SkillFx.Painter g) {
        if (t > e.q.T + 0.02f) return;
        Pos p = hero(e, fx, t);
        for (Row q : e.q.d) if (t >= q.n(2) && t < q.n(3)) row(e, fx, g, q, t, p, win(t, q.n(2), q.n(3)));
        for (float[] l : e.pil) {
            float u = (t - l[0]) / 0.5f;
            if (u < 0 || u >= 1) continue;
            float a = SkillFx.fade(u);
            float wd = Math.max(1, l[2] * 0.5f * a);
            g.px(l[1] - wd / 2, 0, wd, g.H(), fx.c, 0.35f * a);
            g.px(l[1] - wd / 5, 0, wd / 2.5f, g.H(), fx.c2, 0.75f * a);
            g.glow(l[1], 6, l[2] * 1.3f, fx.c, 0.8f * a);
        }
    }

    private static final String[] AB = {"a", "b"};

    /** 그림 이름 뒤에 ':장면1,장면2'가 붙으면 그 장면을 번갈아 그린다 */
    private static void spr(SkillFx.Painter g, String art, float t, float x, float y, boolean flip, float a, float sc) {
        int c = art.indexOf(':');
        String[] f = c < 0 ? AB : art.substring(c + 1).split(",");
        g.spriteS(c < 0 ? art : art.substring(0, c), f[SkillFx.floor(t * 12) % f.length], x, y, flip, a, sc);
    }

    /** 용사에게 붙은 것의 높이: 머리 위(o > 10, 헬기)는 작아져도 머리에 닿지 않고, 화면 위로 나가지 않게 */
    private static float rideY(Run e, SkillFx.Painter g, Pos p, float o) {
        return Math.min(Math.max(p.y + o * e.S, o > 10 ? p.y + 22 : 0), g.H() - 11 * e.S);
    }

    /** 날아가는 것 하나 (화살 · 탄 · 폭탄 · 구슬 · 포탄) */
    private static void shot(Run e, SkillFx.Fx fx, SkillFx.Painter g, String look, float x, float y, float dx, float dy) {
        float d = SkillFx.hypot(dx, dy);
        if (d == 0) d = 1;
        float ux = dx / d;
        float uy = dy / d;
        float S = e.S;
        switch (look) {
            case "bomb":
                g.disc(x, y, 2.2f * S, 0xff2a2433, 1);
                g.px(x, y + 2 * S, 1, 1, 0xffffe08a, 1);
                g.glow(x, y, 6 * S, 0xffff9f43, 0.5f);
                return;
            case "orb":
                g.disc(x, y, 2.4f * S, fx.c, 1);
                g.disc(x, y, 1.2f * S, fx.c2, 1);
                g.glow(x, y, 9 * S, fx.c, 0.8f);
                return;
            case "shell":
                g.line(x - ux * 9 * S, y - uy * 9 * S, x, y, fx.c, 0.7f);
                g.disc(x, y, 2 * S, 0xffffe9a8, 1);
                g.glow(x, y, 9 * S, 0xffff9f43, 0.9f);
                return;
            default: break;
        }
        boolean big = "big".equals(look);
        boolean bullet = "bullet".equals(look);
        float L = (big ? 13 : bullet ? 5 : 8) * S;
        g.line(x - ux * L, y - uy * L, x, y, bullet ? 0xffffe9a8 : fx.c, 1);
        if (big) {
            g.line(x - ux * L, y - uy * L + 1, x, y + 1, fx.c2, 1);
            g.glow(x, y, 9 * S, fx.c, 0.8f);
        }
        g.px(x, y, 1, 1, SkillFx.WHITE, 1);
        g.glow(x, y, 4 * S, fx.c, 0.55f);
    }

    private static void weapon(Run e, SkillFx.Fx fx, SkillFx.Painter g, float x, float y, float ang, float size, float a) {
        float px = 16 * size * (0.35f + 0.5f * e.S);
        g.glow(x, y, px * 0.75f, fx.c, 0.55f * a);
        g.weapon(e.q, x, y, px, ang, fx.dir < 0, a);
    }

    private static void row(Run e, SkillFx.Fx fx, SkillFx.Painter g, Row q, float t, Pos p, float a) {
        final float S = e.S;
        final float span = SkillFx.clamp((t - q.n(2)) / (q.n(3) - q.n(2)), 0, 1);
        switch (q.kind) {
            case "spr": {
                float gr = SkillFx.easeOut(SkillFx.clamp((t - q.n(2)) / 0.18f, 0, 1));
                float x = X(e, fx, q.n(4), q.n(5));
                spr(g, q.name, t, x, q.n(6) * S, fx.dir < 0, a, S * (0.3f + 0.7f * gr));
                g.glow(x, 3, 12 * S, fx.c, 0.45f * a);
                break;
            }
            case "ride": {
                float x = p.x + fx.dir * q.n(4) * S;
                float y = rideY(e, g, p, q.n(5));
                spr(g, q.name, t, x, y, p.face < 0, a, S);
                g.glow(x, y + 6 * S, 16 * S, fx.c, (t - q.n(2) < 0.25f ? 0.9f : 0.35f) * a);
                break;
            }
            case "fly": fly(e, fx, g, q, t, span, a); break;
            case "meteor": meteor(e, fx, g, q, t, span, a); break;
            case "flame": flame(e, fx, g, q, t, a); break;
            case "rope": {
                float x = X(e, fx, q.n(4), q.n(5));
                float y = q.n(6) * S;
                boolean chain = "chain".equals(q.name);
                int col = "vine".equals(q.name) ? 0xff6fbf5a : chain ? 0xffdfe5ef : fx.c2;
                float u = SkillFx.clamp((t - q.n(2)) / 0.1f, 0, 1);
                float hx = p.x + p.face * 3;
                float hy = p.y + 11;
                g.line(hx, hy, SkillFx.lerp(hx, x, u), SkillFx.lerp(hy, y, u), col, 0.9f * a);
                if (chain) for (int k = 1; k < 6; k++) g.px(SkillFx.lerp(hx, x, u * k / 6), SkillFx.lerp(hy, y, u * k / 6) - 1, 2, 3, 0xff8a93a5, a);
                g.glow(x, y, 5 * S, fx.c, 0.7f * a * u);
                break;
            }
            case "ropeh":
                g.line(p.x, p.y + 12, p.x + fx.dir * q.n(4) * S, rideY(e, g, p, q.n(5)), 0xffc9b48a, a);
                break;
            case "wpn": {
                float u = SkillFx.easeIn(SkillFx.clamp((t - q.n(2)) / Math.min(0.28f, q.n(3) - q.n(2)), 0, 1));
                weapon(e, fx, g, SkillFx.lerp(X(e, fx, q.n(4), q.n(5)), X(e, fx, q.n(8), q.n(9)), u), SkillFx.lerp(q.n(6), q.n(10), u) * S,
                    SkillFx.lerp(q.n(7), q.n(11), u), q.n(12), 0.92f * a);
                break;
            }
            case "wpnh":
                weapon(e, fx, g, p.x + fx.dir * q.n(4) * S, p.y + q.n(5) * S, SkillFx.lerp(q.n(6), q.n(7), span), q.n(8), 0.95f * a);
                break;
            case "spin": {
                float r = q.n(4) * S;
                float cy = p.y + 9;
                float phi = t * 26;
                g.ring(p.x, cy, r, r * 0.8f, fx.c, 0.3f * a);
                for (int k = 0; k < 2; k++) {
                    for (int j = 0; j < 10; j++) {
                        float an = phi + k * SkillFx.PI - j * 0.17f;
                        int s = j < 3 ? 2 : 1;
                        g.px(p.x + SkillFx.cos(an) * r, cy + SkillFx.sin(an) * r * 0.8f, s, s, j < 3 ? fx.c2 : fx.c, (1 - j / 11f) * a);
                        if (j < 6) g.px(p.x + SkillFx.cos(an) * r * 0.75f, cy + SkillFx.sin(an) * r * 0.6f, 1, 1, fx.c, (0.7f - j / 10f) * a);
                    }
                }
                g.glow(p.x, cy, r * 1.4f, fx.c, 0.6f * a);
                break;
            }
            case "arc": {
                float f = SkillFx.fade(span);
                float x = X(e, fx, q.n(4), q.n(5));
                float y = q.n(6) * S;
                float r = q.n(7) * S;
                float head = 2.2f - 3.4f * SkillFx.clamp(span * 2.4f, 0, 1);
                for (int j = 0; j < 22; j++) {
                    float an = head + j * 0.09f;
                    if (an > 2.3f) break;
                    float k = 1 - j / 22f;
                    for (int n = 0; n < 1 + e.q.vol; n++) {
                        g.px(x + fx.dir * SkillFx.cos(an) * (r - n * 1.5f), y + SkillFx.sin(an) * (r - n * 1.5f), 1, 1, n > 0 ? fx.c : fx.c2, f * k);
                    }
                }
                g.glow(x + fx.dir * r * 0.4f, y, r * 1.2f, fx.c, 0.6f * f);
                break;
            }
            case "cut": {
                float f = SkillFx.fade(span);
                float k = SkillFx.clamp(span * 3, 0, 1);
                float x0 = X(e, fx, q.n(4), q.n(5));
                float y0 = q.n(6) * S + 6;
                float x1 = SkillFx.lerp(x0, X(e, fx, q.n(7), q.n(8)), k);
                float y1 = SkillFx.lerp(y0, q.n(9) * S + 6, k);
                for (int n = -e.q.vol; n <= e.q.vol; n++) g.line(x0, y0 + n, x1, y1 + n, n != 0 ? fx.c : fx.c2, f * (n != 0 ? 0.5f : 1));
                g.glow((x0 + x1) / 2, (y0 + y1) / 2, 12 * S, fx.c, 0.5f * f);
                break;
            }
            case "trail":
                for (int k = 5; k >= 1; k--) {
                    float b = t - k * 0.045f;
                    if (b < q.n(2)) continue;
                    Pos o = hero(e, fx, b);
                    if (o.a > 0) g.hero(o.x, o.y, o.face < 0, fx.c, 0.34f * (1 - k / 6f), o.pose);
                }
                break;
            case "ground": ground(e, fx, g, q, t, p, a); break;
            case "portal": {
                float x = X(e, fx, q.n(4), q.n(5));
                float y = Math.min(q.n(6) * S, g.H() - 8);
                float r = q.n(7) * S * SkillFx.easeOut(SkillFx.clamp((t - q.n(2)) / 0.15f, 0, 1));
                boolean sky = q.n(6) > 20;
                float rx = sky ? r : r * 0.55f;
                float ry = sky ? r * 0.3f : r;
                g.disc(x, y, Math.min(rx, ry), 0xff1a1030, 0.75f * a);
                g.ring(x, y, rx, ry, fx.c, a);
                g.ring(x, y, rx * 0.75f, ry * 0.75f, fx.c2, 0.7f * a, t * 8, t * 8 + 4);
                g.glow(x, y, r * 1.6f, fx.c, 0.8f * a);
                break;
            }
            case "shoth": {
                Pos o = hero(e, fx, q.n(2));
                float x0 = o.x + o.face * e.q.tipX(5);
                float y0 = o.y + e.q.tipY(9);
                float x1 = X(e, fx, q.n(4), q.n(5));
                float y1 = q.n(6) * S;
                if (span < 0.35f) g.glow(x0, y0, 6 * S, 0xfffff3a8, 0.8f * (1 - span / 0.35f));
                shot(e, fx, g, q.name, SkillFx.lerp(x0, x1, span), SkillFx.lerp(y0, y1, "bomb".equals(q.name) ? SkillFx.easeIn(span) : span), x1 - x0, y1 - y0);
                break;
            }
            case "shot": {
                float x0 = X(e, fx, q.n(4), q.n(5));
                float x1 = X(e, fx, q.n(7), q.n(8));
                shot(e, fx, g, q.name, SkillFx.lerp(x0, x1, span), SkillFx.lerp(q.n(6), q.n(9), span) * S, x1 - x0, (q.n(9) - q.n(6)) * S);
                break;
            }
            case "bigarrow": bigArrow(e, fx, g, q, span, a); break;
            case "muzzle": {
                float x = X(e, fx, q.n(4), q.n(5));
                float y = q.n(6) * S;
                float r = q.n(7) * S;
                g.disc(x, y, r * 0.5f * a, 0xffffb84a, a);
                g.disc(x, y, r * 0.25f * a, SkillFx.WHITE, a);
                g.glow(x, y, r * 1.8f, 0xffffb84a, a);
                break;
            }
            case "rune": {
                float x = X(e, fx, q.n(4), q.n(5));
                float r = q.n(6) * S * SkillFx.easeOut(SkillFx.clamp((t - q.n(2)) / 0.25f, 0, 1));
                g.ring(x, 2, r, r * 0.22f, fx.c, 0.85f * a);
                g.ring(x, 2, r * 0.7f, r * 0.15f, fx.c2, 0.7f * a);
                for (int k = 0; k < 8; k++) {
                    float an = t * 3 + k * SkillFx.TAU / 8;
                    g.px(x + SkillFx.cos(an) * r * 0.85f, 2 + SkillFx.sin(an) * r * 0.19f, 1, 1 + 2 * S, fx.c2, a);
                }
                g.glow(x, 3, r * 1.1f, fx.c, 0.5f * a);
                break;
            }
            case "swirl": {
                float x = X(e, fx, q.n(4), q.n(5));
                for (int k = 0; k < 24; k++) {
                    float an = t * 14 + k * 0.6f;
                    float r = q.n(6) * S * (6 + k) / 30;
                    g.px(x + SkillFx.cos(an) * r, k * 1.1f * S, 2, 1, k % 3 != 0 ? fx.c : fx.c2, 0.8f * a);
                }
                g.glow(x, 10 * S, q.n(6) * S, fx.c, 0.5f * a);
                break;
            }
            case "sparkle":
                for (int k = 1; k <= 14; k++) {
                    float b = t - k * 0.04f;
                    if (b < q.n(2)) break;
                    Pos o = hero(e, fx, b);
                    float s = SkillFx.sin(k * 7.3f + SkillFx.floor(t * 10));
                    g.px(o.x - fx.dir * 5 * S + s * 3, o.y + 1 - k * 0.5f + SkillFx.cos(k * 3.1f) * 3, 1, 1, k % 2 != 0 ? fx.c2 : fx.c, 1 - k / 15f);
                    if (k % 5 == 0) g.glow(o.x, o.y + 2, 7 * S, fx.c, 0.35f * (1 - k / 15f));
                }
                break;
            case "beamh": {
                float x = SkillFx.lerp(X(e, fx, q.n(4), q.n(5)), X(e, fx, q.n(6), q.n(7)), span);
                int n = (int) Math.ceil(1.5f * S);
                float hx = p.x + p.face * e.q.tipX(5);
                float hy = p.y + e.q.tipY(9);
                for (int k = -n; k <= n; k++) g.line(hx, hy, x + k, 0, k != 0 ? fx.c : SkillFx.WHITE, a * (k != 0 ? 0.55f : 1));
                g.disc(x, 1, 3 * S, fx.c2, a);
                g.glow(x, 2, 13 * S, fx.c, a);
                g.glow(hx, hy, 7 * S, fx.c2, 0.8f * a);
                break;
            }
            case "breath": {
                float x0 = p.x + fx.dir * 14 * S;
                float y0 = p.y + 2 * S;
                float x1 = X(e, fx, q.n(4), q.n(5)) + fx.dir * 6;
                for (int k = 0; k < 26; k++) {
                    float u = (k / 26f + t * 2.4f) % 1;
                    float r = (1 + 5 * u) * S;
                    g.disc(SkillFx.lerp(x0, x1, u), SkillFx.lerp(y0, q.n(6), u) + SkillFx.sin(k * 5 + t * 9) * r * 0.5f, r * 0.55f,
                        k % 3 != 0 ? fx.c : fx.c2, a * (0.75f - 0.5f * u));
                }
                g.glow(x1, 4, 15 * S, fx.c, 0.85f * a);
                g.glow(x0, y0, 8 * S, fx.c2, 0.8f * a);
                break;
            }
            case "bolt": {
                float x = X(e, fx, q.n(4), q.n(5));
                float r = q.n(6) * S;
                int n = 8;
                int f = SkillFx.floor(t * 20);
                float px = x + SkillFx.sin(f * 3.7f) * r * 0.6f;
                float py = g.H();
                for (int k = 1; k <= n; k++) {
                    float nx = k == n ? x : x + SkillFx.sin(f * 5.3f + k * 2.9f) * r * 0.45f;
                    float ny = g.H() * (1 - k / (float) n);
                    for (int i = -1; i <= 1; i++) g.line(px + i, py, nx + i, ny, i != 0 ? fx.c : SkillFx.WHITE, a * (i != 0 ? 0.6f : 1));
                    if (k == 3 || k == 5) g.line(nx, ny, nx + (k == 3 ? 1 : -1) * r * 0.6f, ny - g.H() / (float) n, fx.c2, 0.7f * a);
                    px = nx;
                    py = ny;
                }
                g.ring(x, 1, r, r * 0.22f, fx.c2, 0.8f * a);
                g.glow(x, 2, r * 1.6f, fx.c, a);
                g.glow(x, g.H() * 0.5f, r * 1.2f, fx.c, 0.45f * a);
                break;
            }
            case "spikes": {
                float x = X(e, fx, q.n(4), q.n(5));
                float r = q.n(6) * S;
                for (int k = -3; k <= 3; k++) {
                    float up = SkillFx.easeOut(SkillFx.clamp((t - q.n(2) - Math.abs(k) * 0.03f) / 0.12f, 0, 1));
                    float h = q.n(7) * S * (1 - Math.abs(k) * 0.2f) * up;
                    float w = Math.max(1, r * 0.13f);
                    float cx = x + k * r / 3;
                    for (int i = 0; i < 4; i++) g.px(cx - w * (1 - i / 4f), h * i / 4, 2 * w * (1 - i / 4f), h / 4 + 0.5f, i < 2 ? fx.c : fx.c2, 0.9f * a);
                    g.px(cx, h, 1, 1.5f, SkillFx.WHITE, a * up);
                }
                g.glow(x, q.n(7) * S * 0.35f, r * 1.3f, fx.c, 0.75f * a);
                break;
            }
            case "laser": {
                float x0 = p.x + p.face * e.q.tipX(6);
                float y0 = p.y + e.q.tipY(9);
                float x1 = SkillFx.lerp(x0, X(e, fx, q.n(4), q.n(5)), SkillFx.clamp((t - q.n(2)) / 0.08f, 0, 1));
                float y1 = q.n(6) * S;
                int n = (int) Math.ceil(2 * S);
                for (int k = -n; k <= n; k++) {
                    boolean core = Math.abs(k) < n * 0.5f;
                    g.line(x0, y0 + k * 0.6f, x1, y1 + k, core ? SkillFx.WHITE : fx.c, a * (core ? 1 : 0.6f));
                }
                g.disc(x0, y0, 3 * S, fx.c2, a);
                for (int k = 0; k <= 3; k++) g.glow(SkillFx.lerp(x0, x1, k / 3f), SkillFx.lerp(y0, y1, k / 3f), 10 * S, fx.c, 0.7f * a);
                break;
            }
            case "orbit": {
                float x = X(e, fx, q.n(4), q.n(5));
                float y = q.n(6) * S;
                float r = SkillFx.lerp(q.n(7), q.n(8), SkillFx.easeIn(span)) * S;
                g.ring(x, y, r, r * 0.75f, fx.c, 0.5f * a);
                int n = (int) q.n(9);
                for (int k = 0; k < n; k++) {
                    float an = k * SkillFx.TAU / n + span * 3;
                    float deg = (float) Math.toDegrees(Math.atan2(-SkillFx.sin(an) * 0.75f, -SkillFx.cos(an) * fx.dir));
                    weapon(e, fx, g, x + SkillFx.cos(an) * r, Math.max(3, y + SkillFx.sin(an) * r * 0.75f), deg, 0.8f, 0.95f * a);
                }
                break;
            }
            case "nova": {
                float f = SkillFx.fade(span);
                float x = X(e, fx, q.n(4), q.n(5));
                float r = q.n(6) * S * SkillFx.easeOut(span);
                g.ring(x, 1, r, r * 0.25f, fx.c2, f);
                g.ring(x, 1, r * 0.8f, r * 0.2f, fx.c, 0.8f * f);
                g.ring(x, 0, r * 0.9f, r * 0.9f, fx.c, 0.55f * f, 0, SkillFx.PI);
                g.glow(x, 3, r * 1.3f, fx.c, 0.8f * f);
                break;
            }
            case "col": {
                float x = X(e, fx, q.n(4), q.n(5));
                float w = q.n(6) * S * SkillFx.easeOut(SkillFx.clamp((t - q.n(2)) / 0.14f, 0, 1)) * (0.9f + 0.1f * SkillFx.sin(t * 40));
                g.px(x - w / 2, 0, w, g.H(), fx.c, 0.4f * a);
                g.px(x - w / 3.2f, 0, w / 1.6f, g.H(), fx.c2, 0.6f * a);
                g.px(x - w / 8, 0, w / 4, g.H(), SkillFx.WHITE, 0.9f * a);
                for (int k = 0; k < 8; k++) g.px(x + SkillFx.sin(k * 2.4f) * w * 0.7f, (k * 6 + t * 60) % g.H(), 1, 2, fx.c2, a);
                g.glow(x, 4, w * 1.3f, fx.c, a);
                g.glow(x, g.H() * 0.6f, w, fx.c, 0.5f * a);
                break;
            }
            case "clone": {
                float x = X(e, fx, q.n(4), q.n(5));
                float y = Math.min(q.n(6) * S, TOP);
                g.hero(x, y, q.n(7) * fx.dir < 0, fx.c, 0.8f * a, q.name);
                g.glow(x, y + 7, 11, fx.c, 0.5f * a);
                break;
            }
            case "orbh": orb(e, fx, g, q, t, p, a); break;
            case "comet":
                for (int k = 9; k >= 1; k--) {
                    float b = t - k * 0.03f;
                    if (b < q.n(2)) continue;
                    Pos o = hero(e, fx, b);
                    float f = 1 - k / 11f;
                    g.disc(o.x, o.y + 6, 3.2f * S * f, k % 2 != 0 ? fx.c : fx.c2, 0.6f * f);
                    if (k % 3 == 0) g.glow(o.x, o.y + 6, 9 * S, fx.c, 0.4f * f);
                }
                break;
            default: break;
        }
    }

    /** 날아가는 그림 (늑대 · 불사조 · 폭격기 · 거대한 망치 …) */
    private static void fly(Run e, SkillFx.Fx fx, SkillFx.Painter g, Row q, float t, float v, float a) {
        int ease = (int) q.n(11);
        float u = ease == 1 ? SkillFx.easeOut(v) : ease == 2 ? SkillFx.easeIn(v) : v;
        float x = SkillFx.lerp(X(e, fx, q.n(4), q.n(5)), X(e, fx, q.n(7), q.n(8)), u);
        float y = SkillFx.lerp(q.n(6), q.n(9), u) * e.S;
        float k = q.n(10) * e.S;
        spr(g, q.name, t, x, y, q.n(12) * fx.dir < 0, SkillFx.clamp((t - q.n(2)) / 0.05f, 0, 1), k);
        g.glow(x, y + 5 * k, 11 * k, fx.c, 0.5f * a);
    }

    /** 덩어리 색 [몸, 밝은 곳, 꼬리, 테두리] */
    private static int[] lumpColors(String look, SkillFx.Fx fx) {
        switch (look) {
            case "fire": return new int[] {0xffc2401a, 0xffffb347, 0xffff7a2a, 0xffffe08a};
            case "ice": return new int[] {0xff7fc0f0, 0xffe8f8ff, 0xffa8dcff, 0xffffffff};
            case "iron": return new int[] {0xff4a5160, 0xff8f9ab0, 0xff8a93a5, 0xffd5dcea};
            case "rock": return new int[] {0xff6e5a48, 0xffa68c70, 0xffb09a80, 0xffd8c8a8};
            case "dark": return new int[] {0xff1a1030, 0xff3a2060, 0xff7a4ad0, 0xffc8a0ff};
            default: return new int[] {fx.c, fx.c2, fx.c, fx.c};
        }
    }

    /** 꼬리를 끄는 큰 덩어리: 운석 · 포탄 · 빙산 · 바위 · 마력 */
    private static void meteor(Run e, SkillFx.Fx fx, SkillFx.Painter g, Row q, float t, float v, float a) {
        int[] M = lumpColors(q.name, fx);
        // 떨어지는 것은 땅에 닿는 순간까지 또렷하고, 튀어 오르는 조각만 서서히 사라진다
        if (q.n(9) <= q.n(6)) a = SkillFx.clamp((t - q.n(2)) / 0.08f, 0, 1);
        float x0 = X(e, fx, q.n(4), q.n(5));
        float x1 = X(e, fx, q.n(7), q.n(8));
        float y0 = q.n(6) * e.S;
        float y1 = q.n(9) * e.S;
        float r = q.n(10) * e.S;
        float far = SkillFx.hypot(x1 - x0, y1 - y0);
        if (far > 1) for (int k = 7; k >= 1; k--) {
            float u = v - k * r * 0.45f / far;
            if (u < 0) continue;
            g.disc(SkillFx.lerp(x0, x1, u), SkillFx.lerp(y0, y1, u), r * (1 - k / 9f), k % 2 != 0 ? M[2] : M[3], 0.45f * (1 - k / 9f) * a);
        }
        float x = SkillFx.lerp(x0, x1, v);
        float y = SkillFx.lerp(y0, y1, v);
        g.glow(x, y, r * 2.2f, M[2], 0.8f * a);
        boolean lump = "rock".equals(q.name) || "ice".equals(q.name);
        if (lump) for (int k = 0; k < 6; k++) g.disc(x + SkillFx.cos(k * 1.05f + 0.4f) * r * 0.62f, y + SkillFx.sin(k * 1.05f + 0.4f) * r * 0.62f, r * (k % 2 != 0 ? 0.46f : 0.58f), k % 3 != 0 ? M[0] : M[2], a);
        g.disc(x, y, lump ? r * 0.8f : r, M[0], a);
        g.disc(x - r * 0.18f * fx.dir, y + r * 0.2f, r * 0.66f, M[1], 0.9f * a);
        for (int k = 0; k < 4; k++) g.px(x + SkillFx.cos(k * 1.9f + 1) * r * 0.5f, y + SkillFx.sin(k * 2.7f) * r * 0.5f, Math.max(1, r * 0.22f), Math.max(1, r * 0.16f), k % 2 != 0 ? M[0] : M[3], 0.8f * a);
        if (!lump) g.ring(x, y, r, r, M[3], 0.8f * a);
    }

    /** 타오르는 불바다 (스킬 색 불꽃 혀) */
    private static void flame(Run e, SkillFx.Fx fx, SkillFx.Painter g, Row q, float t, float a) {
        float x = X(e, fx, q.n(4), q.n(5));
        float r = q.n(6) * e.S;
        float gr = SkillFx.easeOut(SkillFx.clamp((t - q.n(2)) / 0.16f, 0, 1));
        int n = Math.max(3, Math.round(r / 2.5f));
        float w = Math.max(1.5f, r / n * 1.3f);
        for (int k = -n; k <= n; k++) {
            float c = 1 - Math.abs(k) / (n + 1f);
            float h = q.n(7) * e.S * gr * (0.25f + 0.75f * c) * (0.72f + 0.28f * SkillFx.sin(t * 19 + k * 2.3f));
            float cx = x + k * r / n;
            float wv = SkillFx.sin(t * 11 + k) * 1.5f;
            g.px(cx - w / 2, 0, w, h * 0.5f, fx.c, 0.75f * a);
            g.px(cx - w / 3 + wv * 0.5f, h * 0.5f, w * 0.67f, h * 0.3f, fx.c, 0.65f * a);
            g.px(cx - w / 6 + wv, h * 0.8f, w / 3, h * 0.2f, fx.c2, 0.7f * a);
            g.px(cx - w / 4, 0, w / 2, h * 0.42f * c, fx.c2, 0.85f * a);
        }
        g.glow(x, q.n(7) * e.S * 0.3f, r * 1.5f, fx.c, 0.8f * a);
        g.glow(x, q.n(7) * e.S * 0.7f, r, fx.c, 0.45f * a);
    }

    private static void ground(Run e, SkillFx.Fx fx, SkillFx.Painter g, Row q, float t, Pos p, float a) {
        float x0 = X(e, fx, q.n(4), q.n(5));
        float xe = X(e, fx, q.n(6), q.n(7));
        if ("rail".equals(q.name)) {
            float x1 = SkillFx.lerp(x0, xe, SkillFx.clamp((t - q.n(2)) / 0.3f, 0, 1));
            g.line(x0, 1, x1, 1, 0xffc4ccda, a);
            int n = SkillFx.floor(Math.abs(x1 - x0) / 4);
            for (int k = 0; k <= n; k++) g.px(x0 + SkillFx.sign(x1 - x0) * k * 4, 0, 2, 1, 0xff8a5a34, a);
            return;
        }
        boolean dust = "dust".equals(q.name);
        boolean fire = "fire".equals(q.name);
        float x1 = e.q.still ? xe : (xe - x0) * (p.x - x0) > 0 ? (Math.abs(p.x - x0) < Math.abs(xe - x0) ? p.x : xe) : x0;
        int n = SkillFx.floor(Math.abs(x1 - x0) / 3);
        for (int k = 0; k <= n; k++) {
            float x = x0 + SkillFx.sign(x1 - x0) * k * 3;
            float f = 0.5f + 0.5f * SkillFx.sin(k * 2.1f + t * 22);
            if (dust) g.px(x, f * 3 * e.S, 2, 2, 0xffd8d0c0, 0.45f * a * (0.4f + k / (n + 1f)));
            else if (fire) {
                g.px(x, 0, 2, (1.5f + 4 * f) * e.S, FIRE, 0.8f * a);
                g.px(x, 0, 1, (1 + 2 * f) * e.S, 0xffffe08a, a);
            } else g.px(x, f * 2, 2, 1, k % 2 != 0 ? fx.c : fx.c2, 0.8f * a);
            if (k % 5 == 0) g.glow(x, 2, 7 * e.S, fire ? FIRE : fx.c, (dust ? 0.15f : 0.45f) * a);
        }
    }

    private static void bigArrow(Run e, SkillFx.Fx fx, SkillFx.Painter g, Row q, float span, float a) {
        float u = SkillFx.easeIn(span);
        float x0 = X(e, fx, q.n(4), q.n(5));
        float x1 = X(e, fx, q.n(7), q.n(8));
        float y0 = q.n(6) * e.S;
        float y1 = q.n(9) * e.S;
        float x = SkillFx.lerp(x0, x1, u);
        float y = SkillFx.lerp(y0, y1, u);
        float d = SkillFx.hypot(x1 - x0, y1 - y0);
        if (d == 0) d = 1;
        float ux = (x1 - x0) / d;
        float uy = (y1 - y0) / d;
        float L = q.n(10) * e.S;
        for (int n = -1; n <= 1; n++) {
            g.line(x - ux * L - uy * n, y - uy * L + ux * n, x + ux * L * 0.6f - uy * n, y + uy * L * 0.6f + ux * n, n != 0 ? fx.c : fx.c2, a);
        }
        for (int k = 0; k < 5; k++) {
            float s = (5 - k) * 0.8f * e.S;
            float bx = x + ux * (L * 0.6f + k);
            float by = y + uy * (L * 0.6f + k);
            g.line(bx - uy * s, by + ux * s, bx + uy * s, by - ux * s, SkillFx.WHITE, a);
            float cx = x - ux * (L - k * 1.5f);
            float cy = y - uy * (L - k * 1.5f);
            float w = 3 * e.S;
            g.line(cx - uy * w, cy + ux * w, cx + uy * w, cy - ux * w, fx.c, 0.8f * a);
        }
        g.glow(x, y, L * 1.2f, fx.c, 0.7f * a);
    }

    private static void orb(Run e, SkillFx.Fx fx, SkillFx.Painter g, Row q, float t, Pos p, float a) {
        float x = p.x + fx.dir * q.n(4) * e.S;
        float y = p.y + q.n(5);
        float r = q.n(6) * e.S;
        if ("star".equals(q.name)) {
            g.disc(x, y, r * 0.6f, fx.c, a);
            g.disc(x, y, r * 0.35f, SkillFx.WHITE, a);
            for (int k = 0; k < 5; k++) {
                float an = t * 9 + k * SkillFx.TAU / 5;
                g.line(x, y, x + SkillFx.cos(an) * r * 1.2f, y + SkillFx.sin(an) * r * 1.2f, fx.c2, a);
            }
            g.glow(x, y, r * 2.4f, fx.c, a);
            return;
        }
        g.disc(x, y, r, fx.c, 0.28f * a);
        g.ring(x, y, r, r, fx.c, a);
        for (int k = 0; k < 3; k++) g.ring(x, y, r * 0.8f, r * 0.8f, fx.c2, 0.8f * a, -t * 12 + k * 2.1f, -t * 12 + k * 2.1f + 0.9f);
        g.px(x - r * 0.4f, y + r * 0.45f, 2, 2, SkillFx.WHITE, a);
        g.glow(x, y, r * 1.6f, fx.c, 0.55f * a);
    }
}
