package com.calendarpg.app;

/**
 * 보스의 빛: 오라 + 범위 스킬의 빛 (바닥 범위 표시 → 기 모으기 → 터지는 빛 → 남은 불티).
 * desktop/src/renderer/battle/bossfx.js 와 한 줄씩 같은 식.
 */
final class BossFx {
    private BossFx() {}

    interface Pen {
        void px(double x, double y, double w, double h, int color, double a);

        void glow(double x, double y, double r, int color, double a);

        /** 스킬 색 (무지개면 i 마다 다르다) */
        int tint(int i);
    }

    private static final int[] RAINBOW = { 0xffff4d6d, 0xffff9f43, 0xffffd447, 0xff6fdc8c, 0xff4aa8ff, 0xffc07bff };
    private static final double TAU = Math.PI * 2;

    /** 스킬이 터지는 때 (시작부터 초) */
    static double burstAt(String fx) {
        switch (fx) {
            case "orb": return 1.1;
            case "rain": return 1.0;
            case "pillar": return 0.9;
            case "bolt": return 0.95;
            case "beam": return 0.9;
            case "wave": return 1.15;
            case "cloud": return 0.85;
            case "shock": return 0.95;
            case "pool": return 0.9;
            case "slam": return 1.05;
            case "dash": return 1.0;
            default: return 1;
        }
    }

    private static final String[] STAGE = { "spore", "holy", "spore", "water", "fire", "frost", "fire", "dark", "spark", "dark" };

    /** 사냥터 단계(1~10) 보스의 오라 종류 (constants.js STAGE_AURAS) */
    static String stageAura(int n) {
        return n >= 1 && n <= STAGE.length ? STAGE[n - 1] : "";
    }

    private static double frac(double v) {
        return v - Math.floor(v);
    }

    private static int mod(int a, int n) {
        return Math.floorMod(a, n);
    }

    private static double clamp01(double v) {
        return Math.max(0, Math.min(1, v));
    }

    private static int tint(String kind, int c, int d, double t, int i) {
        return "prism".equals(kind) ? RAINBOW[mod(i + (int) Math.floor(t * 5), 6)] : i % 2 == 1 ? d : c;
    }

    static void aura(Pen g, double bx, double cy, double gy, double w, double t, String kind, int c, int d, boolean front) {
      final double p = 0.5 + 0.5 * Math.sin(t * 2.4);
      final double R = w / 2;
      if (!front) {
        // 몸 뒤 후광 두 겹 + 발밑 빛 웅덩이
        g.glow(bx, cy, R + 12 + 3 * p, tint(kind, c, d, t, 0), 0.42 + 0.16 * p);
        g.glow(bx, cy, R + 1, tint(kind, c, d, t, 1), 0.4);
        g.px(bx - R - 5, gy - 1, w + 10, 2, tint(kind, c, d, t, 0), 0.3 + 0.2 * p);
        g.px(bx - R + 2, gy - 2, w - 4, 1, tint(kind, c, d, t, 1), 0.3 + 0.2 * p);
        if ("holy".equals(kind) || "prism".equals(kind) || "fire".equals(kind)) {
          // 천천히 도는 빛살
          for (int k = 0; k < 8; k++) {
            final double a = t * 0.5 + (k * TAU) / 8;
            for (int j = 0; j < 7; j++) {
              final double r = R - 4 + j * 3;
              g.px(bx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.85, 2, 2, tint(kind, c, d, t, k), 0.5 * (1 - j / 7.0));
            }
          }
        }
      }
      for (int i = front ? 1 : 0; i < 14; i += 2) {
        final double q = frac(t * ("water".equals(kind) || "spore".equals(kind) ? 0.45 : 0.8) + i * 0.618);
        final double side = mod(i * 37, 41) / 40.0 - 0.5; // -0.5 ~ 0.5
        final double x0 = bx + side * (w + 10);
        final double fade = Math.min(1, q * 5) * (1 - q);
        switch (kind) {
          case "fire": {
            final int s = q < 0.4 ? 3 : q < 0.7 ? 2 : 1;
            g.px(x0 + Math.sin(t * 6 + i) * 2, gy - 3 - q * 46, s, s + 1, q < 0.35 ? d : c, Math.min(1, fade * 1.6));
            break;
          }
          case "spark": {
            // 셋 중 하나만 번쩍, 줄기마다 다른 모양
            final int n = (int) Math.floor(t * 9 + i * 0.37) * 13 + i * i * 5;
            if (mod(n, 3) != 0) break;
            double x = bx + (mod(n * 29, 41) / 40.0 - 0.5) * (w + 14);
            double y = gy - 6 - mod(n * 17, 34);
            for (int j = 0; j < 5; j++) {
              final double nx = x + mod(n * 5 + j * j * 3 + j * i, 9) - 4;
              g.px(Math.min(x, nx), y, Math.abs(nx - x) + 1, 1, j % 2 == 1 ? 0xffffffff : c, 0.9);
              g.px(nx, y, 1, 3, d, 0.9);
              x = nx;
              y += 3;
            }
            break;
          }
          case "frost": {
            final double x = x0 + Math.sin(t * 2 + i) * 3;
            final double y = gy - 48 + q * 46;
            g.px(x - 1, y, 3, 1, d, Math.min(1, fade * 2.4));
            g.px(x, y - 1, 1, 3, 0xffffffff, Math.min(1, fade * 2.4));
            break;
          }
          case "dark": {
            // 바깥에서 몸으로 빨려 드는 소용돌이
            final double a = i * 0.9 + t * 1.8 + q * 2;
            final double r = (R + 12) * (1 - q) + 5;
            final int s = q < 0.5 ? 3 : 2;
            g.px(bx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7, s, s, i % 3 != 0 ? c : d, Math.min(1, fade * 2.6));
            break;
          }
          case "water": {
            final double x = x0 + Math.sin(t * 3 + i) * 2;
            final double y = gy - 4 - q * 44;
            g.px(x, y, 3, 3, c, Math.min(1, fade * 1.6));
            g.px(x, y, 1, 1, 0xffffffff, Math.min(1, fade * 2.4));
            break;
          }
          case "spore": {
            final double x = x0 + Math.sin(t * 1.4 + i * 2) * 6;
            final double y = gy - 4 - q * 44;
            if (i % 4 < 2) g.glow(x + 1, y + 1, 5, c, fade);
            g.px(x, y, 2, 2, i % 3 != 0 ? d : c, Math.min(1, fade * 2.4));
            break;
          }
          default: {
            // holy · prism: 몸 둘레를 도는 빛 알갱이 (앞뒤로 나눠 그려 감싸 도는 것처럼)
            final double a = (i / 14.0) * Math.PI + t * 1.6;
            final int s = mod((int) Math.floor(a / Math.PI), 2) == 1 ? -1 : 1;
            final double x = bx + Math.cos(a) * s * (R + 6);
            final double y = cy + 6 + (front ? 1 : -1) * Math.abs(Math.sin(a)) * 8 - (i % 4) * 4;
            g.px(x, y, 2, 2, tint(kind, c, d, t, i), 0.9);
            g.px(x, y, 1, 1, 0xffffffff, 0.9);
          }
        }
      }
    }

    static void area(Pen g, double lo, double hi, double bx, double cy, double gy, double top, double mt, double hit) {
      final double w = hi - lo;
      final double mid = (lo + hi) / 2;
      if (mt < hit) {
        // 바닥 범위 표시: 가운데부터 차오르고, 다 차면 터진다. 양 끝엔 빛 울타리
        final double u = clamp01((mt - 0.1) / (hit - 0.1));
        final double blink = 0.5 + 0.2 * Math.sin(mt * 22);
        g.px(lo, gy - 1, w, 2, g.tint(0), 0.35 + 0.2 * blink);
        g.px(mid - (w / 2) * u, gy - 2, w * u, 3, g.tint(1), 0.55 + 0.3 * blink);
        for (int j = 0; j < 7; j++) {
          final double a = (1 - j / 7.0) * (0.25 + 0.45 * u);
          g.px(lo, gy - 4 - j * 3, 2, 3, g.tint(j), a);
          g.px(hi - 2, gy - 4 - j * 3, 2, 3, g.tint(j), a);
          g.px(lo + 2, gy - 4 - j * 3, w - 4, 3, g.tint(j), a * 0.22);
        }
        // 보스 몸으로 빛이 모인다
        final double k = clamp01(mt / 0.7);
        g.glow(bx, cy, 14 + 20 * k, g.tint(0), 0.3 + 0.4 * k);
        for (int i = 0; i < 10; i++) {
          final double q = frac(mt * 2.2 + i * 0.37);
          final double a = (i * TAU) / 10 + mt * 2;
          final double r = 34 * (1 - q);
          g.px(bx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.8, 2, 2, i % 2 == 1 ? 0xffffffff : g.tint(i), 0.9 * q);
        }
        return;
      }
      final double e = clamp01((mt - hit) / 0.6);
      if (e < 1) {
        final double f = 1 - e;
        // 범위 전체가 번쩍 → 커지는 빛 + 빛기둥 여러 줄 + 양옆으로 퍼지는 충격파
        g.px(lo - 4, top, w + 8, gy - top, g.tint(0), 0.3 * f * f);
        g.glow(mid, gy - 8, w * 0.5 + 10 + 18 * e, g.tint(0), 0.85 * f);
        g.glow(mid, gy - 8, w * 0.25 + 8, 0xffffffff, 0.7 * f * f);
        for (int i = 0; i < 7; i++) {
          final double x = lo + 3 + ((w - 6) * i) / 6;
          final double h = (gy - top) * (0.55 + 0.45 * frac(i * 0.618)) * Math.min(1, e * 8) * (0.35 + 0.65 * f);
          g.px(x - 2, gy - h, 5, h, g.tint(i), 0.45 * f);
          g.px(x, gy - h, 1, h, 0xffffffff, 0.75 * f);
        }
        final double s = 1 - f * f;
        for (int j = 0; j < 8; j++) {
          final double a = f * (1 - j / 9.0);
          g.px(mid - (w / 2 + 14) * s, gy - 1 - j * 2, 3, 2, j < 2 ? 0xffffffff : g.tint(j), a);
          g.px(mid + (w / 2 + 14) * s - 3, gy - 1 - j * 2, 3, 2, j < 2 ? 0xffffffff : g.tint(j), a);
        }
        for (int i = 0; i < 16; i++) {
          final double vx = (mod(i * 53, 97) / 97.0 - 0.5) * (w + 30);
          final double vy = 22 + mod(i * 31, 26);
          g.px(mid + vx * e, gy - 3 - vy * Math.sin(e * Math.PI * 0.8), 2, 2, i % 3 != 0 ? g.tint(i) : 0xffffffff, f);
        }
      }
      // 남은 열기: 바닥 빛 + 떠오르는 불티
      final double r = clamp01((1.8 - mt) / 0.5);
      g.px(lo, gy - 1, w, 2, g.tint(0), 0.55 * r);
      for (int i = 0; i < 9; i++) {
        final double q = frac(mt * 1.1 + i * 0.618);
        g.px(lo + (mod(i * 41, 53) / 53.0) * w, gy - 3 - q * 26, 1, 2, g.tint(i), r * (1 - q));
      }
    }
}
