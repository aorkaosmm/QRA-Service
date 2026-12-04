package com.calendarrpg.app;

/**
 * 사냥터 단계 몬스터 · 보스 그림: 원거리 몬스터 투사체, 보스 스킬 예고와 효과 (광원 포함).
 * Windows 작업표시줄 사냥 화면의 battle/stagefx.js 와 같은 그림 (같은 순서 · 같은 값).
 * 좌표는 도트, y = 땅에서 위로. g = 그리기 도구 (SkillFx.Painter).
 */
final class StageFx {
    private StageFx() { }

    private static final double TAU = Math.PI * 2;
    private static final int WHITE = 0xffffffff;

    static float clamp01(float u) {
        return Math.max(0, Math.min(1, u));
    }

    /** 정해진 값의 흔들림 (같은 입력 → 같은 값, 두 필드가 같은 모양) */
    static double noise(double a) {
        double v = Math.sin(a * 12.9898) * 43758.5453;
        return v - Math.floor(v);
    }

    /* ── 원거리 몬스터 투사체 ─────────────────────────── */

    static void drawMobShot(Field.MobShot s, SkillFx.Painter g) {
        int d = s.vx < 0 ? -1 : 1;
        if (s.glow > 0) g.glow(s.x, s.y, s.glow, s.color, 0.7f);
        switch (s.kind) {
            case "sting":
                g.line(s.x - d * 3, s.y, s.x - d, s.y, 0xff3a2a1a, 1);
                g.px(s.x, s.y, 1, 1, s.color, 1);
                break;
            case "ice":
                g.line(s.x - d * 4, s.y, s.x - d, s.y, s.color, 0.9f);
                g.px(s.x, s.y, 1, 1, WHITE, 1);
                g.px(s.x - d * 2, s.y + 1, 1, 1, WHITE, 0.6f);
                break;
            case "spark":
                g.px(s.x, s.y, 1, 1, WHITE, 1);
                g.px(s.x - d, s.y + (((int) Math.floor(s.t * 30)) % 2 != 0 ? 1 : -1), 1, 1, s.color, 1);
                g.px(s.x - d * 2, s.y, 1, 1, s.color, 0.7f);
                break;
            case "seed":
            case "rock":
            case "poison":
                g.px(s.x - 1, s.y - 1, 2, 2, s.color, 1);
                g.px(s.x - 1, s.y, 1, 1, WHITE, 0.55f);
                if ("rock".equals(s.kind)) g.px(s.x, s.y - 1, 1, 1, 0xff6a5c4a, 1);
                if ("seed".equals(s.kind)) g.px(s.x, s.y - 1, 1, 1, 0xff3f8f48, 1);
                break;
            default:
                // 빛 구슬 (저주 · 불 · 어둠 · 심연)
                g.disc(s.x, s.y, s.size >= 3 ? 2 : 1.5f, s.color, 1);
                g.px(s.x, s.y, 1, 1, "dark".equals(s.kind) || "abyss".equals(s.kind) ? 0xffefe2ff : WHITE, 1);
                g.px(s.x - d * 2, s.y, 1, 1, s.color, 0.5f);
        }
    }

    /** 투사체가 용사에게 맞은 자리 */
    static void drawMobHit(float x, float y, int color, float u, SkillFx.Painter g) {
        float a = 1 - clamp01(u);
        g.ring(x, y, 2 + 4 * u, 2 + 4 * u, color, a);
        g.px(x, y, 1, 1, WHITE, a);
        g.glow(x, y, 6, color, 0.6f * a);
    }

    /* ── 보스 스킬 예고 (힘 모으기 + 맞을 자리 표시) ───────────────── */

    /** 땅 위 띠 (x0~x1, 높이 0~hgt) */
    private static void band(SkillFx.Painter g, float x0, float x1, float hgt, int color, float a) {
        if (x1 < x0) { float t = x0; x0 = x1; x1 = t; }
        g.px(x0, 0, x1 - x0 + 1, hgt, color, a);
    }

    /** b = 보스, c = 시전 { t, dir, spots }, sk = 스킬, wide = 필드 폭 */
    static void drawTele(Field.Slime b, Field.BossCast c, Field.BossSkill sk, SkillFx.Painter g, float wide) {
        float u = clamp01(c.t / Math.max(0.1f, sk.tele));
        float blink = 0.55f + 0.45f * (float) Math.sin(c.t * 18);
        int col = sk.color;
        float cy = b.y + 7 * b.size;
        g.glow(b.x, cy, 8 + 10 * u, col, 0.25f + 0.45f * u);
        switch (sk.kind) {
            case "nova": {
                float R = sk.radius;
                band(g, b.x - R, b.x + R, 1, col, (0.15f + 0.25f * u) * blink);
                g.px(b.x - R, 0, 1, 4, col, blink);
                g.px(b.x + R, 0, 1, 4, col, blink);
                for (int i = 0; i < 10; i++) {
                    double a = (i / 10.0) * TAU + c.t * 3;
                    float rr = 4 + (R - 4) * (1 - u);
                    g.px(b.x + (float) Math.cos(a) * rr, cy + (float) Math.sin(a) * rr * 0.45f, 1, 1, i % 2 != 0 ? WHITE : col, 0.85f);
                }
                break;
            }
            case "charge":
                for (int k = 0; k < 6; k++) {
                    float x = b.x + c.dir * (6 * b.size + k * 7 + ((c.t * 28) % 7));
                    g.px(x, 1, 2, 1, col, (0.35f + 0.55f * u) * (1 - k / 7f));
                    g.px(x + c.dir, 2, 1, 1, col, (0.35f + 0.55f * u) * (1 - k / 7f));
                }
                break;
            case "drop": {
                boolean meteor = "meteor".equals(sk.obj);
                for (float x : c.spots) {
                    float rr = sk.radius * (0.35f + 0.65f * u);
                    band(g, x - rr, x + rr, 1, 0xff000000, 0.2f + 0.25f * u);
                    g.ring(x, 1, sk.radius, 1.3f, col, 0.55f * blink);
                    if (meteor) g.glow(x, g.H() - 2, 6 + 10 * u, col, 0.55f * u);
                }
                break;
            }
            case "pool":
                for (float x : c.spots) {
                    g.ring(x, 0.5f, sk.radius, 1, col, 0.6f * blink);
                    g.px(x, 1, 1, 1, col, 0.8f * u);
                }
                break;
            case "tornado":
                for (int i = 0; i < 4; i++) {
                    float a0 = c.t * 9 + i * 1.3f;
                    g.ring(b.x + c.dir * 8, 2 + i * 2, 3 + i, 1, col, 0.6f * u, a0, a0 + 3.4f);
                }
                break;
            case "spikes":
                for (int i = 0; i < sk.count; i++) {
                    float x = b.x + c.dir * (12 + i * sk.step);
                    boolean on = u * sk.count > i;
                    g.px(x - 1, 0, 3, 1, col, (on ? 0.9f : 0.3f) * blink);
                    if (on) g.px(x + (i % 2 != 0 ? 1 : -1), 1, 1, 1, WHITE, 0.7f);
                }
                break;
            case "summon":
                for (float x : c.spots) {
                    g.ring(x, 1, 7, 2, col, 0.6f + 0.3f * blink);
                    for (int k = 0; k < 6; k++) {
                        double a = (k / 6.0) * TAU + c.t * 4;
                        g.px(x + (float) Math.cos(a) * 7, 1 + (float) Math.sin(a) * 2, 1, 1, WHITE, 0.8f);
                    }
                    g.glow(x, 2, 6, col, 0.45f * u);
                }
                break;
            case "bolt":
                for (float x : c.spots) {
                    g.ring(x, 1, sk.radius, 1.2f, col, 0.6f * blink);
                    g.px(x, 0, 1, 3, col, blink);
                    g.px(x - 6, g.H() - 4, 12, 3, 0xff5a5f7a, 0.75f);
                    g.px(x - 4, g.H() - 2, 8, 2, 0xff767c9a, 0.75f);
                    if (noise(Math.floor(c.t * 20) + x) > 0.72) g.glow(x, g.H() - 3, 8, col, 0.7f);
                }
                break;
            case "beam": {
                float x0 = b.x + c.dir * 8 * b.size * 0.5f;
                float x1 = c.dir > 0 ? wide + 2 : -2;
                float y = Math.max(2, sk.height / 2);
                g.line(x0, y, x1, y, col, (0.25f + 0.5f * u) * blink);
                g.glow(x0, y, 4 + 10 * u, col, 0.4f + 0.5f * u);
                break;
            }
            default:
        }
    }

    /* ── 보스 스킬 효과 (hazard) ─────────────────────── */

    /**
     * z.kind: nova(폭발) · drop(떨어지는 바위/운석) · glob(독액 덩이) · pool(독 웅덩이) · tornado(회오리) ·
     * spike(얼음 가시) · bolt(낙뢰) · beam(광선) · rise(소환 빛)
     */
    static void drawHazard(Field.Hazard z, SkillFx.Painter g, float wide) {
        switch (z.kind) {
            case "nova": {
                float u = clamp01(z.t / z.life);
                float e = 1 - clamp01(z.t / 0.3f);
                float r = 4 + (z.r - 4) * (1 - e * e);
                float a = 1 - u;
                g.glow(z.x, z.y, r * 1.2f, z.color, 0.8f * a);
                band(g, z.x - r, z.x + r, 2, z.color, 0.45f * a);
                g.ring(z.x, z.y, r, r * 0.55f, z.color, a);
                g.ring(z.x, z.y, r * 0.7f, r * 0.4f, WHITE, 0.6f * a);
                break;
            }
            case "drop": {
                boolean meteor = "meteor".equals(z.obj);
                if (z.hitT >= 0) {
                    // 땅에 부딪힌 자리
                    float u = clamp01(z.hitT / 0.45f);
                    float a = 1 - u;
                    g.ring(z.x, 1, z.r * (0.6f + 0.8f * u), 2 + 2 * u, meteor ? 0xffffd08a : z.color, a);
                    g.glow(z.x, 2, meteor ? 18 : 8, z.color, (meteor ? 0.95f : 0.5f) * a);
                    if (meteor) band(g, z.x - z.r, z.x + z.r, 2, 0xffff7a2a, 0.5f * a);
                    break;
                }
                if (z.t < z.delay) break;
                float near = clamp01(1 - z.y / (g.H() + 10));
                band(g, z.x - z.r * near, z.x + z.r * near, 1, 0xff000000, 0.3f * near);
                if (meteor) {
                    g.line(z.x, z.y, z.x - 3, z.y + 8, 0xffffd08a, 0.6f);
                    g.glow(z.x, z.y, 14, z.color, 0.9f);
                    g.disc(z.x, z.y, 4, 0xffff7a2a, 1);
                    g.disc(z.x, z.y, 2.5f, 0xffffd08a, 1);
                    g.px(z.x, z.y, 1, 1, WHITE, 1);
                } else {
                    g.line(z.x, z.y + 3, z.x, z.y + 7, WHITE, 0.35f);
                    g.disc(z.x, z.y, 2.5f, 0xff9a8a74, 1);
                    g.px(z.x - 1, z.y, 2, 1, 0xffd6c8b0, 1);
                    g.px(z.x + 1, z.y - 2, 1, 1, 0xff6a5c4a, 1);
                }
                break;
            }
            case "glob":
                g.glow(z.x, z.y, 4, z.color, 0.6f);
                g.disc(z.x, z.y, 1.5f, z.color, 1);
                g.px(z.x, z.y, 1, 1, WHITE, 0.7f);
                break;
            case "pool": {
                float a = clamp01(z.t / 0.15f) * clamp01((z.life - z.t) / 0.5f);
                band(g, z.x - z.r, z.x + z.r, 1, z.color, 0.75f * a);
                band(g, z.x - z.r + 2, z.x + z.r - 2, 2, z.color, 0.4f * a);
                for (int k = 0; k < 4; k++) {
                    float bt = (float) ((z.t * 1.4 + noise(k + z.seed)) % 1);
                    float bx = z.x - z.r + 2 + (float) noise(k * 7 + z.seed) * (2 * z.r - 4);
                    g.px(bx, 1 + bt * 4, 1, 1, WHITE, a * (1 - bt));
                }
                g.glow(z.x, 1, z.r + 2, z.color, 0.35f * a);
                break;
            }
            case "tornado": {
                float a = clamp01(z.t / 0.2f) * clamp01((z.life - z.t) / 0.3f);
                for (int yy = 0; yy < 16; yy++) {
                    float wy = (z.w / 2) * (0.35f + (0.65f * yy) / 15);
                    float off = (float) Math.sin(z.t * 14 + yy * 0.8f) * 1.5f;
                    g.px(z.x + off - wy, yy, wy * 2, 1, z.color, 0.35f * a);
                    g.px(z.x + off + (float) Math.sin(z.t * 20 + yy) * wy * 0.8f, yy, 1, 1, WHITE, 0.7f * a);
                }
                g.glow(z.x, 7, 10, z.color, 0.3f * a);
                break;
            }
            case "spike": {
                float k = z.t - z.delay;
                if (k < 0) break;
                float hgt = k < 0.08f ? 10 * (k / 0.08f) : k < 0.45f ? 10 : 10 * (1 - (k - 0.45f) / 0.15f);
                for (int yy = 0; yy < hgt; yy++) {
                    int w = Math.max(1, Math.round((1 - yy / 10f) * 4));
                    g.px(z.x - w / 2f, yy, w, 1, z.color, 1);
                    if (yy % 2 == 0) g.px(z.x - w / 2f, yy, 1, 1, WHITE, 0.8f);
                }
                if (k < 0.25f) g.glow(z.x, 3, 7, z.color, 0.6f * (1 - k / 0.25f));
                break;
            }
            case "bolt": {
                float k = z.t - z.delay;
                if (k < 0) break;
                float a = 1 - clamp01(k / 0.3f);
                float x = z.x;
                for (int yy = g.H(); yy > 0; yy -= 3) {
                    float nx = z.x + (float) (noise(yy * 0.37 + z.seed + Math.floor(k * 30)) - 0.5) * 4;
                    g.line(x, yy, nx, yy - 3, WHITE, a);
                    g.line(x + 1, yy, nx + 1, yy - 3, z.color, 0.8f * a);
                    x = nx;
                }
                g.glow(z.x, 1, 10, z.color, a);
                g.glow(z.x, g.H() / 2f, 8, z.color, 0.5f * a);
                break;
            }
            case "beam": {
                float a = clamp01(z.t / 0.08f) * clamp01((z.life - z.t) / 0.2f);
                float x1 = z.dir > 0 ? wide + 2 : -2;
                band(g, z.x, x1, z.hgt, z.color, 0.55f * a);
                g.px(Math.min(z.x, x1), z.hgt * 0.35f, Math.abs(x1 - z.x), Math.max(1, z.hgt * 0.3f), WHITE, 0.85f * a);
                for (float x = Math.min(z.x, x1); x < Math.max(z.x, x1); x += 12) g.glow(x, z.hgt / 2, z.hgt, z.color, 0.35f * a);
                for (int i = 0; i < 6; i++) {
                    float fx = z.x + z.dir * (float) noise(i + Math.floor(z.t * 24)) * Math.abs(x1 - z.x);
                    g.px(fx, z.hgt, 2, 1, WHITE, 0.8f * a);
                }
                break;
            }
            case "rise": {
                float u = clamp01(z.t / z.life);
                g.glow(z.x, 3, 8, z.color, 0.7f * (1 - u));
                g.ring(z.x, 1, 7 * (1 - u * 0.5f), 2, z.color, 1 - u);
                for (int k = 0; k < 4; k++) g.px(z.x - 4 + k * 3, 2 + u * 10 + k, 1, 1, WHITE, 1 - u);
                break;
            }
            default:
        }
    }
}
