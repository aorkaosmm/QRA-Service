package com.calendarrpg.app;

import java.util.Arrays;

/**
 * 풀세트 이펙트 무늬 (set-fx.js setFxParts 와 같은 식): 한 세트(또는 한 레이드 세트) 장비 네 부위를 모두 끼면
 * 용사 둘레에 세트 테마마다 다른 빛 무늬가 돈다. Windows 필드(battle.js drawSetFx)와 같은 장면이 나오도록
 * 계산은 모두 double 로, 정수 고르기(pick)는 정수 곱셈 · 나머지만 쓴다.
 * 한 장면 = 도트 단위, 발밑 가운데 기준 · 위가 +y.
 *  glows: 용사 뒤 부드러운 빛 [x, y, r, c, a], dots: 도트 [x, y, w, h, c, a, front(1 = 용사 앞)].
 *  c = 0 이면 세트 장식 색, 1 이면 세트 보석 색.
 */
final class SetFx {
    static final int GLOW = 5;
    static final int DOT = 7;

    /** 한 장면 (그릴 때마다 다시 채워 쓴다: 매 프레임 새로 만들지 않는다) */
    static final class Parts {
        double[] glows = new double[GLOW * 4];
        double[] dots = new double[DOT * 40];
        int nGlows;
        int nDots;

        void clear() {
            nGlows = 0;
            nDots = 0;
        }

        void glow(double x, double y, double r, int c, double a) {
            if ((nGlows + 1) * GLOW > glows.length) glows = Arrays.copyOf(glows, glows.length * 2);
            int i = nGlows++ * GLOW;
            glows[i] = x;
            glows[i + 1] = y;
            glows[i + 2] = r;
            glows[i + 3] = c;
            glows[i + 4] = a;
        }

        void dot(double x, double y, double w, double h, int c, double a, boolean front) {
            if ((nDots + 1) * DOT > dots.length) dots = Arrays.copyOf(dots, dots.length * 2);
            int i = nDots++ * DOT;
            dots[i] = x;
            dots[i + 1] = y;
            dots[i + 2] = w;
            dots[i + 3] = h;
            dots[i + 4] = c;
            dots[i + 5] = Math.max(0, Math.min(1, a));
            dots[i + 6] = front ? 1 : 0;
        }
    }

    private SetFx() {}

    private static final double TAU = Math.PI * 2;

    /** 0 ~ 1 사이로 감기 */
    static double frac(double v) {
        return ((v % 1) + 1) % 1;
    }

    /** 정수 → 0 ~ n-1 */
    static long pick(long s, long mul, long n) {
        return ((s * mul) % n + n) % n;
    }

    /** 풀세트 테두리 진하기 (set-fx.js setFxOutline): 용사 둘레 1도트 세트 장식 색 테두리가 숨 쉬듯 */
    static double outline(double t) {
        return 0.45 + 0.2 * Math.sin(t * 3);
    }

    /** 무늬 kind 의 t 초 장면을 out 에 채운다 (set-fx.js setFxParts) */
    static void parts(String kind, double t, Parts out) {
        out.clear();
        if (kind == null || kind.isEmpty()) return;
        // 모든 무늬: 몸을 감싸는 은은한 세트 빛 (보석 색, 천천히 맥박)
        out.glow(0, 9, 13, 1, 0.2 + 0.07 * Math.sin(t * 2.4));
        switch (kind) {
            case "flames": // 화염: 발밑 불빛 + 피어오르는 불씨
                out.glow(0, 2, 10, 0, 0.35);
                for (int k = 0; k < 10; k++) {
                    double ph = frac(t * 0.9 + k / 10.0);
                    out.dot(Math.sin(k * 2.1 + t * 1.7) * (5 + (k % 3) * 2), ph * 20, 1, 1, ph < 0.5 ? 1 : 0, 1 - ph, k % 2 == 0);
                }
                break;
            case "rage": // 광전: 몸을 감싸고 일렁이는 붉은 불길
                out.glow(0, 7, 11, 0, 0.28);
                for (int k = 0; k < 8; k++) {
                    double h = Math.round(3 + 3 * Math.abs(Math.sin(t * 6 + k * 1.3)));
                    double x = -7 + k * 2;
                    out.dot(x, 1, 1, h, 0, 0.55, k % 2 == 0);
                    out.dot(x, 1 + h, 1, 1, 1, 0.9, k % 2 == 0);
                }
                break;
            case "frost": // 서리: 허리를 도는 눈송이 + 내리는 눈
                for (int k = 0; k < 8; k++) {
                    double ang = t * 1.2 + (k * TAU) / 8;
                    out.dot(Math.cos(ang) * 9, 7 + Math.sin(ang) * 3 + Math.sin(t * 2 + k) * 1.5, 1, 1, k % 2, 0.9, Math.sin(ang) < 0);
                }
                for (int k = 0; k < 4; k++) {
                    double ph = frac(t * 0.5 + k / 4.0);
                    out.dot(Math.sin(k * 1.9) * 8, 18 - ph * 18, 1, 1, 1, 1 - ph * 0.5, true);
                }
                break;
            case "sparks": { // 뇌전: 몸 둘레에서 튀는 번개 조각 + 깜빡이는 빛
                double flick = Math.abs(Math.sin(t * 17));
                out.glow(0, 8, 9, 0, 0.15 + 0.15 * flick);
                for (int k = 0; k < 6; k++) {
                    long s = (long) Math.floor(t * 6) + k * 17L;
                    double x = pick(s, 37, 17) - 8;
                    double y = 2 + pick(s, 53, 15);
                    out.dot(x, y, 1, 1, k % 2, 0.95, k % 2 == 0);
                    out.dot(x + 1, y + 1, 1, 1, k % 2, 0.7, k % 2 == 0);
                }
                break;
            }
            case "halo": // 성스러움: 머리 위 빛 고리 + 빛기둥 + 오르는 빛
                out.glow(0, 9, 10, 1, 0.25);
                for (int k = 0; k < 12; k++) {
                    double ang = t * 1.5 + (k * TAU) / 12;
                    out.dot(Math.cos(ang) * 5, 18 + Math.sin(ang) * 1.2, 1, 1, 0, 0.9, Math.sin(ang) < 0);
                }
                for (int k = 0; k < 3; k++) {
                    double ph = frac(t * 0.6 + k / 3.0);
                    out.dot(-4 + k * 4, 2 + ph * 14, 1, 1, 1, 1 - ph, true);
                }
                break;
            case "smoke": // 그림자: 발밑 어둠 + 피어오르는 그림자 연기
                out.glow(0, 2, 11, 0, 0.3);
                for (int k = 0; k < 8; k++) {
                    double ph = frac(t * 0.6 + k / 8.0);
                    out.dot(Math.sin(k * 2.7 + t) * 6 + Math.sin(ph * 6 + k) * 1.5, ph * 16, ph < 0.5 ? 2 : 1, 1, k % 3 == 0 ? 1 : 0, 0.85 * (1 - ph), k % 2 == 1);
                }
                break;
            case "leaves": // 생명: 소용돌이치며 오르는 잎
                for (int k = 0; k < 8; k++) {
                    double ph = frac(t * 0.4 + k / 8.0);
                    double ang = ph * TAU * 1.5 + k;
                    out.dot(Math.cos(ang) * (8 - ph * 3), ph * 18, 2, 1, k % 2, 1 - ph * 0.6, Math.sin(ang) < 0);
                }
                break;
            case "stars": // 별: 둘레를 도는 반짝이는 별 (가운데 + 십자)
                for (int k = 0; k < 6; k++) {
                    double ang = t * 0.8 + (k * TAU) / 6;
                    double x = Math.cos(ang) * 10;
                    double y = 8 + Math.sin(ang * 2) * 4;
                    double tw = 0.5 + 0.5 * Math.sin(t * 6 + k * 1.7);
                    boolean front = Math.sin(ang) < 0;
                    out.dot(x, y, 1, 1, k % 2, tw, front);
                    out.dot(x + 1, y, 1, 1, k % 2, tw * 0.45, front);
                    out.dot(x - 1, y, 1, 1, k % 2, tw * 0.45, front);
                    out.dot(x, y + 1, 1, 1, k % 2, tw * 0.45, front);
                    out.dot(x, y - 1, 1, 1, k % 2, tw * 0.45, front);
                }
                break;
            case "drips": // 피 · 슬라임: 허리를 도는 붉은 안개 + 떨어지는 방울
                for (int k = 0; k < 10; k++) {
                    double ang = t * 2 + (k * TAU) / 10;
                    out.dot(Math.cos(ang) * 8, 6 + Math.sin(ang) * 2.5, 1, 1, 0, 0.7, Math.sin(ang) < 0);
                }
                for (int k = 0; k < 4; k++) {
                    double ph = frac(t * 0.8 + k / 4.0);
                    out.dot(-6 + k * 4, 14 - ph * 14, 1, 2, 1, 1 - ph, true);
                }
                break;
            case "wind": // 질풍: 몸을 감아 도는 바람 줄
                for (int k = 0; k < 6; k++) {
                    double ang = t * 3 + (k * TAU) / 6;
                    out.dot(Math.cos(ang) * 9 - 1, 3 + k * 2.2 + Math.sin(ang), 3, 1, k % 2, 0.55, Math.sin(ang) < 0);
                }
                break;
            case "runes": // 마도: 허리 높이에서 도는 룬 고리
                out.glow(0, 7, 8, 1, 0.2);
                for (int k = 0; k < 8; k++) {
                    double ang = t + (k * TAU) / 8;
                    out.dot(Math.cos(ang) * 10, 7 + Math.sin(ang) * 2.5, k % 2 != 0 ? 1 : 2, k % 2 != 0 ? 2 : 1, 0, 0.85, Math.sin(ang) < 0);
                }
                break;
            case "shield": // 수호: 몸을 감싼 방패막 (빛이 둘레를 돈다)
                for (int k = 0; k < 20; k++) {
                    double ang = (k * TAU) / 20;
                    out.dot(Math.cos(ang) * 10, 8 + Math.sin(ang) * 10, 1, 1, k % 5 == 0 ? 1 : 0, 0.3 + 0.6 * Math.max(0, Math.sin(ang + t * 3)), true);
                }
                break;
            case "feathers": // 사냥꾼: 흔들리며 내려앉는 깃털
                for (int k = 0; k < 5; k++) {
                    double ph = frac(t * 0.35 + k / 5.0);
                    out.dot(Math.sin(ph * TAU * 1.5 + k * 1.3) * 7, 20 - ph * 20, 2, 1, k % 2, 1 - ph * 0.4, k % 2 == 1);
                }
                break;
            case "quake": { // 거인 사냥: 발밑에서 퍼지는 흙먼지 고리 + 튀는 돌
                double ph = frac(t * 0.8);
                for (int k = 0; k < 12; k++) {
                    double ang = (k * TAU) / 12;
                    double r = 4 + ph * 9;
                    out.dot(Math.cos(ang) * r, 1 + Math.sin(ang) * 1.2, 1, 1, k % 2, (1 - ph) * 0.9, Math.sin(ang) < 0);
                }
                for (int k = 0; k < 3; k++) {
                    double p2 = frac(t * 1.3 + k / 3.0);
                    out.dot((k - 1) * 8, Math.sin(p2 * Math.PI) * 4, 1, 1, 1, 0.8, true);
                }
                break;
            }
            case "coins": // 황금: 빙글 돌며 오르는 동전 + 반짝임
                for (int k = 0; k < 6; k++) {
                    double ph = frac(t * 0.5 + k / 6.0);
                    out.dot(Math.sin(k * 2.4) * 7, ph * 18, Math.abs(Math.sin(t * 6 + k)) > 0.5 ? 2 : 1, 2, 0, 1 - ph, k % 2 == 0);
                }
                for (int k = 0; k < 3; k++) out.dot(-6 + k * 6, 6 + k * 4, 1, 1, 1, Math.max(0, Math.sin(t * 5 + k * 2.1)), true);
                break;
            case "glyphs": // 학자: 머리 높이에서 떠도는 글자 조각
            default:
                for (int k = 0; k < 6; k++) {
                    double ang = t * 0.9 + (k * TAU) / 6;
                    double x = Math.cos(ang) * 9;
                    double y = 12 + Math.sin(ang) * 2 + Math.sin(t * 2 + k);
                    boolean front = Math.sin(ang) < 0;
                    out.dot(x, y, 1, 2, k % 2, 0.85, front);
                    out.dot(x + 1, y + 1, 1, 1, k % 2, 0.85, front);
                }
                break;
        }
    }
}
