package com.calendarpg.app;

/**
 * 보스의 빛: 오라 + 공격 종류 19가지 (예고 모양 · 터지는 모양).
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

    private static void drop(Pen g, String shape, double x, double y, double t) {
      switch (shape) {
        case "blade":
          g.px(x - 1, y - 9, 3, 12, 0xffeef3fa, 1);
          g.px(x - 3, y - 10, 7, 2, 0xffffd447, 1);
          g.px(x - 1, y - 13, 3, 3, 0xff8a5a33, 1);
          break;
        case "coin":
          g.px(x - 3, y - 3, 6, 6, 0xffffd447, 1);
          g.px(x - 1, y - 2, 2, 4, 0xfffff3a8, 1);
          g.px(x - 3, y + 2, 6, 1, 0xffc28a14, 1);
          break;
        case "snow":
          g.px(x - 3, y, 7, 1, g.tint(0), 1);
          g.px(x, y - 3, 1, 7, g.tint(0), 1);
          g.px(x - 1, y - 1, 3, 3, 0xffffffff, 1);
          break;
        case "star":
          g.px(x - 4, y - 1, 9, 2, g.tint(0), 1);
          g.px(x - 1, y - 4, 2, 9, g.tint(0), 1);
          g.px(x - 2, y - 2, 4, 4, 0xffffffff, 1);
          break;
        case "feather":
          for (int j = 0; j < 6; j++) g.px(x - 3 + j, y - 6 + j * 2, 3, 2, g.tint(j), 1);
          g.px(x + 2, y + 5, 1, 3, 0xffffffff, 1);
          break;
        case "spear":
          g.px(x - 7, y - 1, 14, 3, g.tint(0), 1);
          g.px(x - 10, y, 5, 1, 0xffffffff, 1);
          g.px(x + 5, y - 2, 2, 5, 0xffffffff, 0.6);
          break;
        case "hammer": {
          // 빙글빙글 도는 망치
          final double a = t * 18;
          for (int j = 0; j < 5; j++) g.px(x + Math.cos(a) * (j * 2 - 6), y + Math.sin(a) * (j * 2 - 6), 2, 2, 0xff8a5a33, 1);
          g.px(x + Math.cos(a) * 6 - 4, y + Math.sin(a) * 6 - 4, 8, 8, 0xff8f97ab, 1);
          g.px(x + Math.cos(a) * 6 - 3, y + Math.sin(a) * 6 - 3, 3, 3, 0xffffffff, 0.8);
          break;
        }
        case "rock":
          g.px(x - 3, y - 3, 7, 7, g.tint(0), 1);
          g.px(x - 2, y - 2, 2, 2, 0xffffffff, 0.7);
          g.px(x, y - 6, 1, 3, 0xff5aa84a, 1);
          break;
        case "meteor":
          g.px(x - 8, y - 6, 16, 12, g.tint(0), 1);
          g.px(x - 6, y - 8, 12, 16, g.tint(0), 1);
          g.px(x - 5, y - 5, 10, 10, 0xffffd447, 1);
          g.px(x - 3, y - 3, 5, 5, 0xffffffff, 1);
          for (int j = 0; j < 5; j++) g.px(x + 7 + j * 4, y - 5 - j * 2 + Math.sin(t * 30 + j) * 2, 4, 4, g.tint(j), 0.8 - j * 0.14);
          break;
        case "drop":
          g.px(x - 1, y - 5, 3, 8, g.tint(0), 1);
          g.px(x, y - 9, 1, 5, 0xffffffff, 0.7);
          break;
        default:
          g.px(x - 3, y - 4, 7, 9, g.tint(0), 1);
          g.px(x - 4, y - 3, 9, 7, g.tint(0), 1);
          g.px(x - 2, y - 3, 3, 3, 0xffffffff, 0.9);
      }
    }

    private static void rise(Pen g, String shape, double x, double gy, double h, double t, int i) {
      if (h < 1) return;
      switch (shape) {
        case "flame":
          g.px(x - 5, gy - h * 0.6, 11, h * 0.6, g.tint(i), 0.9);
          g.px(x - 4, gy - h, 8, h, g.tint(i), 1);
          g.px(x - 2, gy - h * 0.8, 4, h * 0.8, 0xffffd447, 1);
          g.px(x - 1, gy - h * 0.5, 2, h * 0.5, 0xffffffff, 0.9);
          for (int j = 0; j < 4; j++) g.px(x - 6 + j * 4, gy - h - 3 - 8 * frac(t * 3 + j * 0.37), 2, 2, 0xffffd447, 0.9);
          break;
        case "tentacle":
          for (int j = 0; j < 14; j++) {
            final double b = Math.sin(j * 0.5 + t * 9 + i) * (1 + j * 0.25);
            g.px(x - 3 + j * 0.2 + b, gy - ((j + 1) * h) / 14, 6 - j * 0.35, h / 14 + 1, g.tint(i), 1);
            g.px(x - 2 + b, gy - ((j + 1) * h) / 14, 1, 1, 0xffffffff, 0.7);
          }
          break;
        case "hand":
          g.px(x - 3, gy - h * 0.7, 6, h * 0.7, g.tint(i), 1);
          g.px(x - 7, gy - h * 0.75, 14, 5, g.tint(i), 1);
          for (int j = 0; j < 4; j++) g.px(x - 7 + j * 4, gy - h * (j == 0 || j == 3 ? 0.92 : 1), 2, h * 0.3, g.tint(i), 1);
          g.px(x - 1, gy - h * 0.7 + 1, 2, 2, 0xffffffff, 1);
          break;
        case "mushroom":
          g.px(x - 1, gy - h * 0.7, 3, h * 0.7, 0xfffff0dc, 1);
          g.px(x - 5, gy - h, 11, h * 0.35, g.tint(i), 1);
          g.px(x - 3, gy - h - 2, 7, 2, g.tint(i), 1);
          g.px(x - 3, gy - h + 1, 2, 2, 0xffffffff, 1);
          g.px(x + 2, gy - h + 2, 2, 2, 0xffffffff, 1);
          break;
        case "root":
          for (int j = 0; j < 9; j++) g.px(x - 3 + j * 0.3 + Math.sin(j * 1.1 + i * 2) * 2.5, gy - ((j + 1) * h) / 9, 7 - j * 0.7, h / 9 + 1, j < 6 ? 0xff8a5a33 : g.tint(i), 1);
          g.px(x + 3, gy - h * 0.7, 4, 2, 0xff6fdc5a, 1);
          break;
        default:
          // 얼음 · 가시
          for (int j = 0; j < 8; j++) g.px(x - 4 + j * 0.5, gy - ((j + 1) * h) / 8, 8 - j, h / 8 + 1, g.tint(i), 0.95);
          g.px(x - 1, gy - h * 0.85, 1, h * 0.75, 0xffffffff, 0.9);
      }
    }

    private static void zap(Pen g, double x, double y0, double gy, double wide, double t, double a) {
      double cx = x;
      final double n = Math.floor(t * 18);
      for (int j = 0; j < 9; j++) {
        final double nx = j == 8 ? x : x + (frac((n + j * 7) * 0.618) - 0.5) * (8 + wide * 2);
        final double y = y0 + ((gy - y0) * j) / 9;
        g.px(Math.min(cx, nx) - wide, y, Math.abs(nx - cx) + 1 + wide * 2, 2, g.tint(j), a);
        g.px(nx - wide, y, 1 + wide * 2, (gy - y0) / 9 + 1, g.tint(j), a);
        g.px(nx, y, 1, (gy - y0) / 9 + 1, 0xffffffff, a);
        cx = nx;
      }
    }

    private static void pop(Pen g, double mid, double gy, double w, double e) {
      final double f = 1 - e;
      g.glow(mid, gy - 5, w * 0.5 + 10 + 8 * e, g.tint(0), 0.9 * f);
      g.px(mid - w / 2, gy - 2, w, 3, 0xffffffff, 0.7 * f * f);
      for (int j = 0; j < 8; j++) {
        final double v = frac(j * 0.618) - 0.5;
        g.px(mid + v * (w + 24) * e, gy - 3 - (12 + 12 * frac(j * 0.37)) * Math.sin(e * 2.6), 2, 2, j < 3 ? 0xffffffff : g.tint(j), f);
      }
    }

    static void hit(Pen g, String k, String shape, double x0, double x1, double gy, double top, double bx, double by, double mt, double at, double tele, int n) {
      if (mt < at - tele) return;
      final double w = x1 - x0;
      final double mid = (x0 + x1) / 2;
      final double H = gy - top;
      if (mt < at) {
        // ── 예고: 공격 종류마다 다르게 ──
        final double u = (mt - (at - tele)) / tele;
        final double blink = 0.5 + 0.3 * Math.sin(mt * 24);
        final double fly = clamp01((mt - (at - Math.min(0.42, tele))) / Math.min(0.42, tele));
        switch (k) {
          case "orb": {
            // 과녁 + 포물선으로 날아가는 것
            for (int j = 0; j < 10; j++) g.px(mid + Math.cos((j * TAU) / 10 + mt * 3) * (w / 2 + 8 * (1 - u)), gy - 2 + Math.sin((j * TAU) / 10 + mt * 3) * 2, 2, 1, g.tint(j), 0.4 + 0.5 * u);
            if (fly > 0) {
              final double x = bx + (mid - bx) * fly;
              final double y = by + (gy - 5 - by) * fly - Math.sin(fly * Math.PI) * 14;
              g.glow(x, y, "meteor".equals(shape) ? 24 : 13, g.tint(0), 0.8);
              for (int j = 1; j < 4; j++) g.px(x + j * 5, y - j * 2 + 1, 3, 2, g.tint(j), 0.6 - j * 0.14);
              drop(g, shape, x, y, mt);
            } else {
              // 보스 앞에 떠서 커지는 구슬
              final double y = by - 8 + 5 * Math.sin(mt * 6 + n * 1.3);
              final double x = bx + 4 + 10 * Math.cos(mt * 4 + n * 1.3);
              g.glow(x, y, 4 + 7 * u, g.tint(n), 0.8);
              g.px(x - 1, y - 1, 3, 3, 0xffffffff, 0.9);
            }
            break;
          }
          case "fall": {
            // 줄어드는 그림자 + 위에서 떨어지는 것
            g.px(mid - (w / 2) * u, gy - 1, w * u, 2, g.tint(0), 0.3 + 0.4 * u);
            g.px(mid, top, 1, H * u, g.tint(1), 0.25);
            if (fly > 0) {
              final double y = top + (gy - 4 - top) * fly * fly;
              final double x = mid + ("star".equals(shape) ? 26 * (1 - fly) : 0);
              for (int j = 1; j < 5; j++) g.px(x + ("star".equals(shape) ? j * 4 : 0) - 1, y - 6 - j * 4, 2, 4, g.tint(j), 0.55 - j * 0.1);
              g.glow(x, y, 9, g.tint(0), 0.6);
              drop(g, shape, x, y, mt);
            }
            break;
          }
          case "bolt": {
            // 먹구름 + 깜빡이는 가는 선
            g.px(x0 - 5, top, w + 10, 5, 0xff2a2a40, 0.85 * u);
            g.px(x0 - 2, top + 5, w + 4, 2, 0xff3c3c5c, 0.85 * u);
            g.px(mid, top + 7, 1, H - 8, g.tint(0), 0.4 * blink);
            g.glow(mid, gy - 2, 4 + 6 * u, g.tint(0), 0.5 * blink);
            break;
          }
          case "beam":
          case "chain": {
            // 조준선 + 입에 모이는 빛
            final double y = by + ("low".equals(shape) ? 12 : "high".equals(shape) ? -12 : 0);
            for (int j = 0; j < 16; j++) g.px(x0 + ((bx - x0) * (j + frac(mt * 3))) / 16, y, 3, 1, g.tint(j), 0.35 + 0.4 * u * blink);
            g.glow(bx, y, 6 + 14 * u, g.tint(0), 0.5 + 0.4 * u);
            g.glow(bx, y, 2 + 6 * u, 0xffffffff, 0.7 * u);
            break;
          }
          case "vortex": {
            // 어두운 구멍이 자라며 사방의 빛을 빨아들인다
            final double y = gy - H * 0.45;
            g.glow(mid, y, 12 + 20 * u, g.tint(0), 0.5 + 0.3 * u);
            for (int j = 0; j < 26; j++) {
              final double q = frac(mt * 0.9 + j * 0.618);
              final double a = j * 0.7 + q * 5 + mt * 2;
              g.px(mid + Math.cos(a) * (w / 2) * (1 - q), y + Math.sin(a) * H * 0.5 * (1 - q), 1 + 2 * q, 1 + 2 * q, g.tint(j), 0.3 + 0.7 * q);
            }
            g.px(mid - 6 * u, y - 4 * u, 12 * u, 8 * u, 0xff120818, 1);
            g.px(mid - 4 * u, y - 6 * u, 8 * u, 12 * u, 0xff120818, 1);
            break;
          }
          case "cage": {
            // 양쪽 창살이 솟아 가운데로 조여든다
            for (int j = 0; j < 3; j++) {
              final double d = (w / 2) * (1.6 - 0.6 * u) - j * 5 * u;
              final double h = H * 0.75 * clamp01(u * 3 - j * 0.3);
              g.px(mid - d, gy - h, 2, h, g.tint(j), 0.9);
              g.px(mid + d - 2, gy - h, 2, h, g.tint(j), 0.9);
            }
            g.px(mid - w / 2, gy - 1, w, 2, g.tint(0), blink);
            break;
          }
          case "claw":
          case "slash":
          case "cross": {
            // 벨 자리에 반짝이는 칼금
            for (int j = 0; j < 7; j++) {
              final double v = j / 6.0 - 0.5;
              g.px(mid + v * w, gy - 14 + ("slash".equals(k) ? 0 : v * 20), 2, 1, g.tint(j), u * blink);
              if ("cross".equals(k)) g.px(mid + v * w, gy - 14 - v * 20, 2, 1, g.tint(j), u * blink);
            }
            g.glow(mid, gy - 12, 5 + 7 * u, g.tint(0), 0.4 * u);
            break;
          }
          case "wave":
          case "sweep":
          case "quake": {
            // 보스 쪽에서 달려 나가는 화살표
            for (int j = 0; j < 5; j++) {
              final double x = x1 - w * frac(mt * 1.4 + j / 5.0);
              for (int i = 0; i < 3; i++) g.px(x + i * 2, gy - 3 - i, 2, 1 + i * 2, g.tint(j), (0.3 + 0.5 * u) * blink);
            }
            g.px(x0, gy - 1, w, 1, g.tint(0), 0.4 + 0.3 * u);
            break;
          }
          case "tide": {
            // 등 뒤에서 물이 차오르고 물마루가 솟는다
            for (int j = 0; j < 9; j++) g.px(x0 + j * 3, gy - H * 0.8 * u * (1 - j / 9.0), 3, H * 0.8 * u * (1 - j / 9.0), g.tint(j), 0.75);
            g.glow(x0 + 6, gy - 16 * u, 22 * u, g.tint(0), 0.6);
            g.px(x0, gy - 2, w * u, 2, g.tint(0), 0.4);
            break;
          }
          case "ring": {
            // 바깥에서 가운데로 조여드는 고리
            for (int j = 0; j < 16; j++) {
              final double a = (j * TAU) / 16;
              g.px(mid + (Math.cos(a) * w * (1.3 - 0.8 * u)) / 2, gy - 12 + Math.sin(a) * 12 * (1.3 - 0.8 * u), 1, 1, g.tint(j), 0.4 + 0.5 * u);
            }
            break;
          }
          default: {
            // blast · spikes · column · cloud · pool: 땅이 갈라지며 새어 나오는 빛
            for (int j = 0; j < 8; j++) {
              final double x = x0 + (w * (j + 0.5)) / 8;
              g.px(x - (w / 16) * u, gy - 1 - (j % 2), (w / 8) * u, 2, g.tint(j), 0.4 + 0.4 * u);
              g.px(x, gy - 3 - 7 * frac(mt * 3 + j * 0.37), 1, 2, g.tint(j), 0.7 * u);
            }
            g.glow(mid, gy, (w / 2) * u + 3, g.tint(0), 0.35 * u);
          }
        }
        return;
      }
      // ── 터짐 ──
      final double life = "cloud".equals(k) ? ("long".equals(shape) ? 1.7 : 1) : "pool".equals(k) ? 1.1 : "wave".equals(k) || "tide".equals(k) || "sweep".equals(k) ? 0.8 : "quake".equals(k) ? 0.65 : "spikes".equals(k) ? 0.55 : "beam".equals(k) ? 0.6 : 0.5;
      final double e = (mt - at) / life;
      if (e >= 1) return;
      final double f = 1 - e;
      switch (k) {
        case "spikes": {
          // 자리에 맞는 개수만큼, 가운데부터 솟았다 들어간다
          final double gap = "hand".equals(shape) || "flame".equals(shape) ? 15 : 9;
          final int cnt = (int) Math.max(1, Math.round(w / gap));
          g.glow(mid, gy - 8, w * 0.5 + 9, g.tint(0), 0.6 * f);
          for (int i = 0; i < cnt; i++) {
            final double v = (i + 0.5) / cnt;
            final double up = clamp01(e * 7 - Math.abs(v - 0.5) * 2) * clamp01(f * 4);
            rise(g, shape, x0 + w * v, gy, H * (0.5 + 0.25 * frac(i * 0.618 + n * 0.3)) * up, mt, i);
          }
          break;
        }
        case "bolt": {
          if (frac(mt * 15) < 0.75) zap(g, mid, top + 4, gy, "big".equals(shape) ? 2 : 0, mt, f);
          if ("big".equals(shape)) {
            zap(g, x0 + w * 0.2, top + 4, gy, 0, mt + 1, f);
            zap(g, x0 + w * 0.8, top + 4, gy, 0, mt + 2, f);
            g.px(x0 - 8, top, w + 16, H, g.tint(0), 0.35 * f * f);
          }
          g.px(x0 - 5, top, w + 10, 5, 0xff2a2a40, 0.85 * f);
          pop(g, mid, gy, w, e);
          break;
        }
        case "column": {
          final double cw = w * (0.4 + 0.6 * f);
          g.glow(mid, gy - H / 2, w * 0.5 + 10, g.tint(n), 0.5 * f);
          g.px(mid - cw / 2, top, cw, H, g.tint(n), 0.75 * f);
          g.px(mid - cw / 6, top, cw / 3, H, 0xffffffff, 0.9 * f);
          g.px(mid - w / 2 - 3, gy - 2, w + 6, 3, g.tint(n), f);
          break;
        }
        case "beam": {
          final boolean thin = "thin".equals(shape);
          final double end = bx - (bx - x0) * clamp01(e * 6);
          final double th = (thin ? 3 : "big".equals(shape) ? 11 : 8) * (e < 0.7 ? 1 : f / 0.3) + Math.sin(mt * 50);
          final double y = by + (thin ? 4 : 0);
          for (int j = 0; j < 5; j++) {
            final double x = end + ((bx - end) * (j + 0.5)) / 5;
            g.glow(x, y, th + 12, g.tint(j), 0.5 * clamp01(f * 3));
            g.px(end + ((bx - end) * j) / 5, y - th / 2, (bx - end) / 5 + 1, th, g.tint(j), 0.85);
          }
          g.px(end, y - th / 6, bx - end, th / 3, 0xffffffff, 0.95);
          for (int j = 0; j < 8; j++) g.px(end + frac(j * 0.618 - mt * 2) * (bx - end), y - th / 2 - 3 + frac(j * 0.37) * (th + 6), 3, 1, 0xffffffff, 0.8 * f);
          break;
        }
        case "chain": {
          final double y = by + ("low".equals(shape) ? 12 : "high".equals(shape) ? -12 : 0);
          final double s = Math.floor(mt * 20);
          double py = y;
          for (int j = 0; j < 16; j++) {
            final double ny = y + (frac((s + j * 5) * 0.618) - 0.5) * 12;
            final double x = bx - ((bx - x0) * (j + 1)) / 16;
            g.px(x, Math.min(py, ny), (bx - x0) / 16 + 1, 2, g.tint(j), f);
            g.px(x, Math.min(py, ny), 2, Math.abs(ny - py) + 2, 0xffffffff, f);
            // 줄기에서 땅으로 튀는 가지
            if (j % 5 == 2) g.px(x, ny, 1, (gy - ny) * f, g.tint(j), 0.6 * f);
            py = ny;
          }
          for (int j = 0; j < 3; j++) g.glow(x0 + ((bx - x0) * j) / 3, y, 14, g.tint(j), 0.7 * f);
          break;
        }
        case "wave":
        case "tide": {
          // 물마루가 자리를 지나간다. tide 는 왼쪽(등 뒤)에서 온다
          final boolean tide = "tide".equals(k);
          final double crest = tide ? x0 + w * e : x1 - w * e;
          final double hh = H * ("big".equals(shape) ? (tide ? 0.85 : 0.65) : 0.38) * Math.min(1, f * 4);
          for (int j = 0; j < 22; j++) {
            final double d = j * 2;
            final double h = hh * Math.exp(-d / 16) + 2 + Math.sin(j * 0.8 + mt * 14);
            final double x = tide ? crest - d : crest + d;
            if (x < x0 - 6 || x > x1 + 6) continue;
            g.px(x, gy - h, 2, h, g.tint(j), 0.8);
            g.px(x, gy - h, 2, 2, 0xffffffff, 0.8);
          }
          // 말려 드는 물마루
          for (int j = 0; j < 5; j++) g.px(tide ? crest + j * 2 : crest - j * 2, gy - hh + j * j * 0.6, 2, 3, 0xffffffff, 0.9 * Math.min(1, f * 4));
          g.glow(crest, gy - hh * 0.6, hh * 0.6 + 10, g.tint(0), 0.7 * Math.min(1, f * 3));
          break;
        }
        case "sweep": {
          // 불기둥이 훑고 지나간 자리에 불길이 남는다
          final double x = x1 - w * clamp01(e * 1.6);
          if (e < 0.63) {
            g.glow(x, gy - H * 0.35, 18, g.tint(0), 0.8);
            g.px(x - 4, gy - H * 0.8, 8, H * 0.8, g.tint(0), 0.7);
            g.px(x - 1, gy - H * 0.8, 3, H * 0.8, 0xffffffff, 0.8);
          }
          for (int j = 0; j < 14; j++) {
            final double q = x0 + (w * (j + 0.5)) / 14;
            final double h = (5 + 6 * frac(mt * 5 + j * 0.618)) * Math.min(1, f * 2);
            if (q >= x) {
              g.px(q - 2, gy - h, 5, h, g.tint(j), 0.8);
              g.px(q - 1, gy - h * 0.6, 2, h * 0.6, 0xffffe95a, 0.9);
            }
          }
          break;
        }
        case "quake": {
          // 갈라진 틈이 달려가며 바위와 빛이 튀어 오른다
          final double run = clamp01(e * 2);
          for (int j = 0; j < 12; j++) {
            final double v = j / 12.0;
            if (v > run) continue;
            final double x = x1 - w * v;
            final double q = clamp01(e * 2 - v);
            final double h = Math.sin(Math.min(1, q) * Math.PI) * (12 + 9 * frac(j * 0.618));
            g.px(x - 3, gy - h - 3, 5, 5, j % 2 != 0 ? 0xff6a5a72 : 0xff8f7d94, clamp01(f * 3));
            g.px(x - 2, gy - h, 2, h, g.tint(j), 0.7 * f);
            g.px(x - w / 24, gy - 1 - (j % 2), w / 12, 2, 0xffffffff, 0.8 * f);
          }
          g.glow(x1 - w * run, gy - 5, 17, g.tint(0), 0.8 * f);
          break;
        }
        case "claw": {
          // 세 줄 발톱 자국
          for (int i = 0; i < 3; i++) {
            for (int j = 0; j < 14; j++) {
              final double v = j / 13.0;
              if (v > e * 5 - i * 0.3) continue;
              final double th = 1 + 3 * Math.sin(v * Math.PI);
              g.px(mid + w * 0.6 - v * w * 1.2 + (i - 1) * 7, gy - 34 + v * 32, th + 1, 3, g.tint(i), f);
              g.px(mid + w * 0.6 - v * w * 1.2 + (i - 1) * 7, gy - 34 + v * 32, th / 2, 2, 0xffffffff, f);
            }
          }
          g.glow(mid, gy - 16, w * 0.6 + 8, g.tint(0), 0.6 * f);
          break;
        }
        case "slash": {
          // 초승달 모양 베기
          for (int j = 0; j < 24; j++) {
            final double v = j / 23.0;
            if (v > e * 5) continue;
            final double a = -0.6 + v * 3.4;
            final double r = w * 0.7;
            final double th = 5 * Math.sin(v * Math.PI);
            g.px(mid + Math.cos(a) * r, gy - 14 + Math.sin(a) * 11 - th / 2, 3, th + 1, g.tint(j), f);
            g.px(mid + Math.cos(a) * r, gy - 14 + Math.sin(a) * 11, 3, 1, 0xffffffff, f);
          }
          g.glow(mid, gy - 12, w * 0.7 + 6, g.tint(0), 0.6 * f);
          break;
        }
        case "cross": {
          // 엑스 자로 갈라지는 빛
          final double r = clamp01(e * 5);
          for (int j = 0; j < 26; j++) {
            final double v = (j / 25.0 - 0.5) * r;
            final double th = 5 * (1 - Math.abs(v) * 1.8) * f + 1;
            g.px(mid + v * w, gy - H * 0.45 + v * H * 0.85 - th / 2, w / 26 + 1, th, g.tint(j), f);
            g.px(mid + v * w, gy - H * 0.45 - v * H * 0.85 - th / 2, w / 26 + 1, th, 0xffffffff, f);
          }
          g.glow(mid, gy - H * 0.45, 14 + w * 0.25, g.tint(0), 0.9 * f);
          break;
        }
        case "ring": {
          // 겹겹이 퍼지는 고리
          for (int i = 0; i < 2; i++) {
            final double r = clamp01(e * 1.5 - i * 0.25);
            for (int j = 0; j < 28; j++) {
              final double a = (j * TAU) / 28;
              final double y = gy - 12 + Math.sin(a) * 24 * r;
              if (y < gy) g.px(mid + (Math.cos(a) * w * r) / 2, y, 3, 2, i > 0 ? 0xffffffff : g.tint(j), f);
            }
          }
          g.glow(mid, gy - 10, 8 + w * 0.4 * e, g.tint(0), 0.6 * f);
          break;
        }
        case "vortex": {
          // 빨아들인 빛이 한꺼번에 뻗어 나간다
          final double y = gy - H * 0.45;
          g.px(x0, top, w, H, g.tint(0), 0.4 * f * f);
          g.glow(mid, y, 14 + w * 0.6 * e, g.tint(0), f);
          g.glow(mid, y, 10 + 16 * e, 0xffffffff, 0.9 * f * f);
          for (int i = 0; i < 14; i++) {
            final double a = (i * TAU) / 14 + 0.2;
            for (int j = 0; j < 4; j++) g.px(mid + (Math.cos(a) * w * (e + j * 0.06)) / 2, y + Math.sin(a) * H * 0.6 * (e + j * 0.06), 3 - j * 0.5, 3 - j * 0.5, g.tint(i), f);
          }
          break;
        }
        case "cage": {
          // 창살이 맞부딪혀 불꽃이 된다
          for (int j = 0; j < 5; j++) {
            final double x = mid + ((j - 2) * w) / 5;
            g.px(x - 1, gy - H * 0.75, 3, H * 0.75, g.tint(j), f);
          }
          g.px(mid - w / 2, gy - H * 0.75, w, 3, 0xffffffff, f);
          g.px(mid - w / 2, gy - 2, w, 3, 0xffffffff, f);
          g.glow(mid, gy - 15, w * 0.5 + 10, g.tint(0), 0.6 * f);
          break;
        }
        case "cloud": {
          // 뭉게뭉게 머무는 안개
          final double a = Math.min(1, Math.min(e * 6, f * 3));
          final int cnt = (int) Math.max(3, Math.round(w / 14));
          for (int i = 0; i < cnt; i++) {
            final double x = x0 + (w * (i + 0.5)) / cnt + Math.sin(mt * 2.5 + i * 2) * 3;
            final double y = gy - 11 - 9 * frac(i * 0.618) - 4 * e;
            final double r = 6 + 4 * Math.min(1, e * 4);
            g.px(x - r, y - r * 0.5, r * 2, r, g.tint(i), 0.4 * a);
            g.px(x - r * 0.6, y - r * 0.8, r * 1.2, r * 1.6, g.tint(i), 0.4 * a);
            g.px(x - r * 0.4, y - r * 0.5, 3, 2, 0xffffffff, 0.5 * a);
            g.px(x + 4, gy - 3 - 24 * frac(mt * 0.8 + i * 0.37), 2, 2, g.tint(i), a);
          }
          g.glow(mid, gy - 13, w * 0.4 + 10, g.tint(0), 0.45 * a);
          break;
        }
        case "pool": {
          // 번지는 웅덩이: 거품이 올랐다 터진다 (fire 는 불꽃)
          final double a = Math.min(1, f * 3);
          final double pw = w * Math.min(1, e * 6);
          g.px(mid - pw / 2, gy - 2, pw, 4, g.tint(0), 0.85 * a);
          g.px(mid - pw / 2 + 3, gy - 3, pw - 6, 1, 0xffffffff, 0.5 * a);
          g.glow(mid, gy - 2, pw * 0.5 + 4, g.tint(0), 0.5 * a);
          for (int j = 0; j < 9; j++) {
            final double q = frac(mt * 1.5 + j * 0.618);
            final double x = mid + (frac(j * 0.37 + 0.1) - 0.5) * (pw - 6);
            if ("fire".equals(shape)) g.px(x - 2, gy - 3 - 10 * q, 4 - 3 * q, 5, j % 2 != 0 ? 0xffffe95a : g.tint(j), a * (1 - q));
            else {
              final double r = 1 + 4 * q;
              g.px(x - r / 2, gy - 3 - 5 * q - r / 2, r, r, g.tint(j), a * (1 - q * q));
              g.px(x - r / 2, gy - 3 - 5 * q - r / 2, 1, 1, 0xffffffff, a);
            }
          }
          break;
        }
        case "blast": {
          // 둥글게 부푸는 폭발
          g.glow(mid, gy - 8, w * 0.5 + 12 + 12 * e, g.tint(0), f);
          g.glow(mid, gy - 6, w * 0.3 + 4, 0xffffffff, 0.9 * f * f);
          for (int j = 0; j < 14; j++) {
            final double a = (j / 13.0) * Math.PI;
            final double r = (w * 0.5 + 8) * Math.min(1, e * 2.5);
            g.px(mid + Math.cos(a) * r - 1, gy - 2 - Math.sin(a) * Math.min(r, H * 0.8), 3, 3, j % 2 != 0 ? 0xffffffff : g.tint(j), f);
          }
          pop(g, mid, gy, w, e);
          break;
        }
        default:
          // orb · fall
          pop(g, mid, gy, w, e);
          if ("meteor".equals(shape)) {
            g.glow(mid, gy - 12, w * 0.6 + 14, g.tint(0), f);
            g.glow(mid, gy - 10, w * 0.35, 0xffffffff, 0.9 * f);
            for (int j = 0; j < 9; j++) g.px(x0 + (w * j) / 8 - 2, gy - 34 * Math.sin((j / 8.0) * Math.PI) * Math.min(1, e * 4) * (0.4 + 0.6 * f), 5, 34 * Math.sin((j / 8.0) * Math.PI) * Math.min(1, e * 4) * (0.4 + 0.6 * f), g.tint(j), 0.7 * f);
          } else if ("blade".equals(shape) || "spear".equals(shape)) drop(g, shape, mid, gy - 3, mt);
      }
    }
}
