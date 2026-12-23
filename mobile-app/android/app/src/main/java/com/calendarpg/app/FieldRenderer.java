package com.calendarpg.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffColorFilter;
import android.graphics.PorterDuffXfermode;
import android.graphics.RadialGradient;
import android.graphics.Rect;
import android.graphics.Shader;
import android.graphics.Typeface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;

/**
 * 하나뿐인 필드(Field)를 그린다. 앱 아래 필드화면 · 라이브 배경화면 · 화면 위 용사 · 홈 위젯이 모두 이 그림을 쓴다.
 * 세계는 216×56 도트이고, 화면에 맞는 정수 배율 S 로 키워서 그린다 (번짐 없는 도트).
 * 그림 순서와 모양은 Windows 작업표시줄 사냥 화면(battle.js · places.js)과 같다.
 */
final class FieldRenderer {
    /** 앱 아래 필드화면: 하늘 · 언덕 · 풀밭 배경 위에 세계 */
    static final int STRIP = 0;
    /** 화면 위 용사: 배경 없이 투명 (다른 앱이 비쳐 보임) */
    static final int OVERLAY = 1;
    /** 라이브 배경화면: 화면 전체 하늘 + 땅, 세계는 화면 80% 높이의 땅 위 */
    static final int WALLPAPER = 2;
    /** 홈 위젯: 용사 주변을 잘라서 */
    static final int WIDGET = 3;

    private static final int W = Field.W;
    private static final int H = Field.H;
    private static final int INK = 0xff1a1423;
    private static final String[] GEM_ORDER = {"ruby", "amber", "topaz", "emerald", "sapphire", "amethyst"};
    private static Typeface font;
    private static final Map<String, Bitmap> CACHE = new LinkedHashMap<String, Bitmap>(256, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Bitmap> e) {
            return size() > 600;
        }
    };

    private final Context ctx;
    final int style;
    private final Paint p = new Paint();
    private final Paint bp = new Paint();
    /** 스킬 이펙트 · 투사체 그리기 (도트 좌표, y = 땅에서 위로) */
    private final CanvasPainter painter = new CanvasPainter(this);
    /** 보스 자세 계산용 (매 프레임 새로 만들지 않는다) */
    private final Field.Pose bossPose = new Field.Pose();
    private final Paint ko = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private final Rect src = new Rect();
    private final Rect dst = new Rect();
    private final List<Sign> signs = new ArrayList<>();
    /** 화면 픽셀 / 도트 */
    int S = 1;
    /** 세계 (0,0) 도트의 화면 위치 (왼쪽 위) */
    int ox;
    int oy;
    int left;
    int top;
    int width = 1;
    int height = 1;
    float density = 2;
    /** 위젯: 보여 줄 세계 창 (도트) */
    int camW = W;
    int camH = H;
    float camX;
    private Bitmap bg;
    private String bgKey = "";
    /** 던전 무대 · 가는 길을 그릴 범위 (세계 도트, 매 프레임 다시 계산) */
    private final Field.Panel ext = new Field.Panel();
    /** 배경화면: 화면 전체를 채우는 장면(던전 · 가는 길)에 드나드는 동안은 어두워지는 막도 화면 전체 */
    private boolean wideFade;
    private int[] twinkle = new int[0];

    private static final class Sign {
        String text;
        float x;
        float y;
        int color;
        float px;
    }

    FieldRenderer(Context c, int style) {
        Context app = c.getApplicationContext();
        ctx = app != null ? app : c;
        this.style = style;
        p.setAntiAlias(false);
        bp.setAntiAlias(false);
        bp.setFilterBitmap(false);
        bp.setDither(false);
        ko.setTypeface(font(ctx));
        ko.setTextAlign(Paint.Align.CENTER);
    }

    static synchronized Typeface font(Context c) {
        if (font == null) {
            try {
                font = Typeface.createFromAsset(c.getAssets(), "fonts/Galmuri11-Bold.ttf");
            } catch (RuntimeException e) {
                font = Typeface.DEFAULT_BOLD;
            }
        }
        return font;
    }

    static boolean isNight() {
        int hr = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
        return hr >= 19 || hr < 6;
    }

    /* ── 배치 ─────────────────────────────── */

    /** 그릴 영역 (화면 픽셀) */
    void layout(int left, int top, int width, int height, float density) {
        this.left = left;
        this.top = top;
        this.width = Math.max(1, width);
        this.height = Math.max(1, height);
        this.density = density;
        if (style == WALLPAPER) {
            S = Math.max(1, this.width / W);
            int ground = top + Math.round(this.height * 0.8f / S) * S;
            ox = left + (this.width - W * S) / 2;
            oy = ground - H * S;
        } else if (style == WIDGET) {
            S = Math.max(1, Math.min(this.width / camW, this.height / camH));
            ox = left - Math.round(camX * S);
            oy = top + this.height - H * S;
        } else {
            S = Math.max(1, Math.min(this.width / W, this.height / H));
            ox = left + (this.width - W * S) / 2;
            oy = top + this.height - H * S;
        }
    }

    /** 발이 닿는 줄 아래 경계 (화면 픽셀) */
    int groundY() {
        return oy + H * S;
    }

    /** 화면 픽셀 → 세계 도트 {x, 땅에서의 높이} */
    float[] toWorld(float px, float py) {
        return new float[]{(px - ox) / S, (groundY() - py) / S};
    }

    /* ── 그리기 ─────────────────────────────── */

    void draw(Canvas c, Field f) {
        synchronized (f) {
            signs.clear();
            if ("travel".equals(f.scene) || "dungeon".equals(f.scene)) wideFade = true;
            else if (f.fade <= 0.01f || "inn".equals(f.scene)) wideFade = false;
            int sx = 0;
            int sy = 0;
            if (f.shake > 0.3f) {
                sx = Math.round((float) Math.sin(f.time * 97) * Math.min(2, f.shake / 2));
                sy = Math.round((float) Math.cos(f.time * 83) * Math.min(1, f.shake / 3));
            }
            background(c, f);
            c.save();
            c.clipRect(left, top, left + width, top + height);
            c.translate(ox + sx * S, oy + sy * S);
            c.scale(S, S);
            world(c, f);
            c.restore();
            c.save();
            c.clipRect(left, top, left + width, top + height);
            if (style != WIDGET) screenText(c, f, sx, sy);
            effects(c, f);
            c.restore();
        }
    }

    /** 위젯용 한 장: 용사를 가운데 두고 camW×camH 도트를 target 크기(정수 배율)로 */
    void widgetFrame(Field f, Bitmap target) {
        target.eraseColor(Color.TRANSPARENT);
        synchronized (f) {
            camX = Math.max(0, Math.min(W - camW, Math.round(f.hero.x - camW / 2f)));
            layout(0, 0, target.getWidth(), target.getHeight(), density);
            draw(new Canvas(target), f);
        }
    }

    private void world(Canvas c, Field f) {
        Field.Hero h = f.hero;
        boolean inField = "field".equals(f.scene);
        placeBack(c, f);

        // 상자 빛기둥
        if (inField) {
            for (Field.Chest ch : f.chests) {
                if (!"opened".equals(ch.state)) continue;
                int col = Field.rarityColor(ch.rarity);
                float fade = ch.openT > 3.0f ? Math.max(0, 1 - (ch.openT - 3.0f) / 0.8f) : 1;
                float pulse = 0.35f + 0.15f * (float) Math.sin(ch.openT * 10);
                int bw = "legendary".equals(ch.rarity) ? 10 : 6;
                int topY = H - 1 - Math.min(H, 70);
                int a = Math.max(0, Math.min(255, Math.round(255 * pulse * fade)));
                p.setShader(new LinearGradient(0, H, 0, topY, (col & 0x00ffffff) | (a << 24), col & 0x00ffffff, Shader.TileMode.CLAMP));
                int x0 = Math.round(ch.x - bw / 2f);
                c.drawRect(x0, topY, x0 + bw, H - 4, p);
                p.setShader(null);
            }
        }

        // 그림자
        if (!"sleep".equals(h.state) && !h.sit && !h.hidden && !(h.mvLock > 0 && h.fxAlpha < 0.1f)) shadow(c, h.x, h.y, "faint".equals(h.state) ? 14 : 10);
        for (Field.Slime s : f.slimes) if (!s.dead) shadow(c, s.x, s.y, 12 * s.size);
        if (inField) for (Field.Chest ch : f.chests) shadow(c, ch.x, ch.y, 11);

        // 상자
        if (inField) {
            for (Field.Chest ch : f.chests) {
                boolean opened = "opened".equals(ch.state);
                float fade = opened && ch.openT > 3.0f ? Math.max(0, 1 - (ch.openT - 3.0f) / 0.8f) : 1;
                bp.setAlpha(Math.round(255 * fade));
                boolean gold = "epic".equals(ch.rarity) || "legendary".equals(ch.rarity);
                Bitmap spr = chest(opened, gold);
                c.drawBitmap(spr, Math.round(ch.x) - 6, H - spr.getHeight() - Math.round(ch.y), bp);
                if (opened) {
                    float rise = Math.min(1, ch.openT / 0.5f);
                    int iy = H - 11 - 14 - Math.round(rise * 12 + (float) Math.sin(ch.openT * 4) * 1.5f);
                    Bitmap ib = ch.artRows != null ? rows("ia|" + ch.artKey, ch.artRows, ch.artPal, false) : item(ch.slot, ch.weaponType, ch.rarity);
                    c.drawBitmap(ib, Math.round(ch.x) - ib.getWidth() / 2, iy, bp);
                }
                bp.setAlpha(255);
            }
            // 동전
            for (Field.Coin co : f.coins) {
                Bitmap spr = PixelArt.coin(ctx, ((int) Math.floor((co.t + co.f) * 8)) % 2, 1);
                c.drawBitmap(spr, Math.round(co.x) - 2, H - 5 - Math.round(co.y), bp);
            }
        }

        // 몬스터 (단계 몬스터 · 보물 슬라임 · 던전 슬라임 · 단계 보스)
        for (Field.Slime s : f.slimes) drawMob(c, f, s);

        // 함께 싸우는 파티원 (보스전)
        if ("dungeon".equals(f.scene)) {
            for (Field.Ally a : f.allies) {
                boolean bob = ((int) Math.floor((f.time + a.phase) * 2.5f)) % 2 == 1;
                String pose = a.swing > 0 ? (a.swing > 0.24f ? "atk0" : a.swing > 0.12f ? "atk1" : "atk2") : bob ? "idle1" : "idle0";
                if (a.walk) pose = ((int) Math.floor((f.time + a.phase) * 14)) % 2 == 1 ? "walk0" : "walk1";
                // 스킬로 움직이는 중 (돌진 · 도약)
                boolean moving = a.mvLock > 0;
                if (moving && a.fxPose != null) pose = a.fxPose;
                boolean flip = moving && a.fxFace < 0;
                float alpha = 0.95f * (moving ? Field.clamp(a.fxAlpha, 0, 1) : 1);
                if (alpha < 0.02f) continue;
                Bitmap spr = PixelArt.hero(ctx, pose, a.gear, 1, flip);
                // 보스 공격에 맞으면 잠깐 하얗게 번쩍
                if (a.hit > 0.06f) spr = white("aw|" + pose + "|" + PixelArt.gearSig(a.gear) + "|" + PixelArt.weaponType(a.gear) + "|" + flip, spr);
                // 3차 직업 발밑 오라 (뒤 → 파티원 → 앞)
                int aura = PixelArt.jobAura(ctx, a.gear);
                float auraA = alpha * auraFade(moving ? a.mvY : 0);
                drawAura(c, a.x, 4, aura, f.time + a.phase, auraA, false);
                bp.setAlpha(Math.round(255 * alpha));
                c.drawBitmap(spr, Math.round(a.x) - (flip ? 15 : 16), H - 4 - 24 - Math.round(moving ? a.mvY : 0), bp);
                bp.setAlpha(255);
                drawAura(c, a.x, 4, aura, f.time + a.phase, auraA, true);
            }
        }

        // 용사
        // (스킬로 움직이는 중이면 스킬이 정한 자세 · 방향 · 투명도)
        boolean moving = h.mvLock > 0;
        boolean blinkHide = !moving && h.invuln > 0 && !"hurt".equals(h.state) && ((int) Math.floor(h.invuln * 14)) % 2 == 0;
        int lift = "sleep".equals(h.state) ? 9 : h.sit ? 4 : 0;
        float heroA = moving ? Field.clamp(h.fxAlpha, 0, 1) : 1;
        // 3차 직업 발밑 오라 (뒤 → 용사 → 앞)
        int aura = !h.hidden && !"sleep".equals(h.state) && !"faint".equals(h.state) ? PixelArt.jobAura(ctx, f.gear) : 0;
        float auraA = heroA * auraFade(h.y);
        drawAura(c, h.x, 0, aura, f.time, auraA, false);
        // 풀세트 이펙트 (뒤 → 용사 → 앞, battle.js 와 같이 용사를 따라 움직인다)
        String setFx = !h.hidden && !"sleep".equals(h.state) && !"faint".equals(h.state) ? f.setFxKind : null;
        drawSetFx(c, h.x, h.y, setFx, f.setFxC1, f.setFxC2, f.time, heroA, false);
        if (!blinkHide && !h.hidden && heroA > 0.02f) {
            int face = moving ? (h.fxFace != 0 ? h.fxFace : h.face) : h.face;
            String pose = moving ? (h.fxPose != null ? h.fxPose : "idle0") : heroPose(h);
            int fx = face < 0 ? 15 : 16;
            Bitmap spr = hero(f, pose, face < 0, h.hitFlash > 0);
            int sx = Math.round(h.x) - fx;
            int sy = H - 24 - Math.round(h.y) - lift;
            // 풀세트 테두리: 용사 둘레 1도트를 세트 장식 색으로 (숨 쉬듯, set-fx.js setFxOutline)
            if (setFx != null) {
                String ok = "so|" + pose + "|" + PixelArt.gearSig(f.gear) + "|" + PixelArt.weaponType(f.gear) + "|" + (face < 0) + "|" + (h.hitFlash > 0) + "|" + f.setFxC1;
                bp.setAlpha(Math.round(255 * Math.min(1, heroA * (float) SetFx.outline(f.time))));
                c.drawBitmap(outline(ok, spr, f.setFxC1), sx - 1, sy - 1, bp);
            }
            bp.setAlpha(Math.round(255 * heroA));
            c.drawBitmap(spr, sx, sy, bp);
            bp.setAlpha(255);
            if (f.bandage) drawBandage(c, h, fx, lift);
        }
        drawAura(c, h.x, 0, aura, f.time, auraA, true);
        drawSetFx(c, h.x, h.y, setFx, f.setFxC1, f.setFxC2, f.time, heroA, true);
        if ("sleep".equals(h.state) && f.panel != null) drawBlanket(c, f.panel);
        if (!"faint".equals(h.state) && !"sleep".equals(h.state) && !h.hidden && heroA > 0.5f) {
            float ratio = h.hp / Math.max(1, f.maxHp);
            drawBar(c, h.x, H - 27 - Math.round(h.y) - lift, 16, ratio, ratio > 0.5f ? 0xff6fdc8c : ratio > 0.25f ? 0xffffd447 : 0xffff4d6d, 1);
        }
        placeFront(c, f);
        drawBossFx(c, f);
        drawSkills(c, f);
        drawStage(c, f);

        // 파티클 (puff = 다리 뒤 구름먼지: 점점 커지며 흐려짐)
        for (Field.Part q : f.parts) {
            float a = 1 - q.t / q.life;
            if (q.twinkle && ((int) Math.floor(q.t * 12)) % 2 == 1) continue;
            float alpha = Math.max(0, Math.min(1, a * (q.puff ? 0.9f : 1.4f)));
            int sz = q.puff ? Math.round(q.size * (1 + q.t / q.life * 1.6f)) : q.size;
            p.setColor(q.color);
            p.setAlpha(Math.round(Color.alpha(q.color) * alpha));
            int x0 = Math.round(q.x - (q.puff ? sz / 2f : 0));
            int y0 = H - 1 - Math.round(q.y) - (q.puff ? sz - 1 : 0);
            c.drawRect(x0, y0, x0 + sz, y0 + sz, p);
        }
        p.setAlpha(255);
        // 던전 보석
        for (Field.GemFx g : f.gemFx) {
            bp.setAlpha(Math.round(255 * Math.max(0, 1 - g.t / 1.1f)));
            c.drawBitmap(gem(g.key), Math.round(g.x) - 5, H - 10 - Math.round(g.y), bp);
        }
        bp.setAlpha(255);
        // 데미지 · 보상 숫자 (3×5 도트 글꼴)
        for (Field.Txt t : f.texts) {
            if (t.t < 0) continue;
            float a = t.t > t.life * 0.65f ? 1 - (t.t - t.life * 0.65f) / (t.life * 0.35f) : 1;
            int pop = t.t < 0.08f ? 1 : 0;
            Bitmap spr = textSprite(t.text, t.color, t.scale);
            bp.setAlpha(Math.round(255 * Math.max(0, Math.min(1, a))));
            int tx = Math.max(1, Math.min(W - spr.getWidth() - 1, Math.round(t.x - spr.getWidth() / 2f)));
            int ty = Math.max(1, H - Math.round(t.y) - spr.getHeight() - pop);
            c.drawBitmap(spr, tx, ty, bp);
        }
        bp.setAlpha(255);
    }

    static String heroPose(Field.Hero h) {
        if ("sleep".equals(h.state)) return "faint";
        if (h.sit) return h.chew > 0 ? "blink" : "idle0";
        if (h.walking && h.run) return ((int) Math.floor(h.anim * 14)) % 2 == 1 ? "walk0" : "walk1";
        switch (h.state) {
            case "attack": {
                // 공격 속도가 빠르면 동작도 빠르게 (battle.js 와 같은 비율)
                float d = h.atkDur > 0 ? h.atkDur : 0.36f;
                return h.t < d / 3 ? "atk0" : h.t < d * 2 / 3 ? "atk1" : "atk2";
            }
            case "hurt": return "hurt";
            case "faint": return "faint";
            case "cheer": return "walk1";
            case "open": return "idle1";
            default:
                if (h.walking) return ((int) Math.floor(h.anim * 8)) % 2 == 1 ? "walk0" : "walk1";
                if (h.anim % 4 < 0.12f) return "blink";
                return ((int) Math.floor(h.anim * 1.6f)) % 2 == 1 ? "idle1" : "idle0";
        }
    }

    /* ── 스킬 이펙트 · 원거리 투사체 (battle.js 의 drawFxAll 과 같은 순서) ─────────────── */

    /** 도트 캔버스에 그리는 도구: 사각 도트와 더하기 합성 광원 */
    private static final class CanvasPainter extends SkillFx.Painter {
        Canvas cv;
        /** 지금 그리는 시전의 필드 · 주인 (용사 · 파티원): 잔상 · 분신 그림에 쓴다 */
        Field field;
        Object owner;
        private final FieldRenderer host;
        private final Paint fill = new Paint();
        private final Paint light = new Paint();

        CanvasPainter(FieldRenderer host) {
            this.host = host;
            light.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.ADD));
        }

        @Override
        void sprite(String name, String frame, float x, float y, boolean flip, float a) {
            if (cv != null) host.skillArt(cv, name, frame, x, y, flip, a);
        }

        @Override
        void hero(float x, float y, boolean flip, int color, float a, String pose) {
            if (cv != null && field != null) host.ownerSprite(cv, field, owner != null ? owner : field.hero, x, y, flip, color, a, pose);
        }

        @Override
        int H() { return H; }

        @Override
        void px(float x, float y, float w, float h, int color, float a) {
            if (a <= 0.01f || w <= 0 || h <= 0) return;
            int hh = Math.max(1, Math.round(h));
            int x0 = Math.round(x);
            int y0 = H - Math.round(y) - hh;
            fill.setColor(color);
            fill.setAlpha(Math.round(Color.alpha(color) * Math.min(1, a)));
            cv.drawRect(x0, y0, x0 + Math.max(1, Math.round(w)), y0 + hh, fill);
        }

        @Override
        void glow(float x, float y, float r, int color, float a) {
            if (a <= 0.01f || r <= 0) return;
            float cx = x + 0.5f;
            float cy = H - 1 - y + 0.5f;
            int c0 = (color & 0x00ffffff) | (Math.round(255 * Math.min(1, a)) << 24);
            light.setShader(new RadialGradient(cx, cy, r, c0, color & 0x00ffffff, Shader.TileMode.CLAMP));
            cv.drawRect(cx - r, cy - r, cx + r, cy + r, light);
            light.setShader(null);
        }

        /** 납작한 광원 (발밑 오라): 가로 rx · 세로 ry 타원, 60% 지점에서 mid 배로 옅어진다 (battle.js G.glowFlat) */
        void glowFlat(float x, float y, float rx, float ry, int color, float a, float mid) {
            if (a <= 0.01f || rx <= 0 || ry <= 0) return;
            float aa = Math.min(1, a);
            int rgb = color & 0x00ffffff;
            int c0 = rgb | (Math.round(255 * aa) << 24);
            int c1 = rgb | (Math.round(255 * aa * mid) << 24);
            cv.save();
            cv.translate(x + 0.5f, H - 1 - y + 0.5f);
            cv.scale(1, ry / rx);
            light.setShader(new RadialGradient(0, 0, rx, new int[] { c0, c1, rgb }, new float[] { 0, 0.6f, 1 }, Shader.TileMode.CLAMP));
            cv.drawRect(-rx, -rx, rx, rx, light);
            light.setShader(null);
            cv.restore();
        }
    }

    /**
     * 3차 직업 발밑 오라 (job-looks.js auraParts · battle.js drawAura 와 같은 식): 납작한 광원 + 천천히 도는 빛 고리 16점 + 피어오르는 빛 알갱이 4개.
     * front = false 면 광원 · 뒤쪽 고리 (용사보다 먼저), true 면 앞쪽 고리 · 빛 알갱이 (용사 다음). (x, y) = 발밑 가운데
     */
    void drawAura(Canvas c, float x, float y, int color, float t, float a, boolean front) {
        if (color == 0 || a <= 0.02f) return;
        painter.cv = c;
        if (!front) {
            float pulse = 0.5f + 0.5f * (float) Math.sin(t * 3);
            painter.glowFlat(x, y + 2.5f, 14, 4.5f, color, (0.8f + 0.2f * pulse) * a, 0.6f);
        }
        for (int k = 0; k < 16; k++) {
            double ang = t * 1.6 + k * Math.PI * 2 / 16;
            double s = Math.sin(ang);
            if ((s < 0) != front) continue;
            painter.px(x + (float) (Math.cos(ang) * 9), y + 2 + (float) (s * 2), 1, 1, color, (float) (0.65 + 0.35 * Math.sin(ang * 2 + t * 4)) * a);
        }
        if (front) {
            for (int k = 0; k < 4; k++) {
                float ph = ((t * 0.7f + k / 4f) % 1 + 1) % 1;
                painter.px(x + (float) Math.sin(k * 2.3f + t * 1.3f) * 7, y + 2 + ph * 14, 1, 1, color, (1 - ph) * a);
            }
        }
    }

    /** 풀세트 이펙트 한 장면 (그릴 때마다 다시 채워 쓴다) */
    private final SetFx.Parts setFxParts = new SetFx.Parts();

    /**
     * 풀세트 이펙트 (set-fx.js setFxParts · battle.js drawSetFx 와 같은 식): 부드러운 빛 · 뒤쪽 도트는 용사보다 먼저(front = false),
     * 앞쪽 도트는 용사 다음(front = true). (x, y) = 발밑 가운데, c1 = 세트 장식 색, c2 = 세트 보석 색
     */
    void drawSetFx(Canvas c, float x, float y, String kind, int c1, int c2, float t, float a, boolean front) {
        if (kind == null || a <= 0.02f) return;
        painter.cv = c;
        SetFx.Parts p = setFxParts;
        SetFx.parts(kind, t, p);
        if (!front) {
            for (int i = 0; i < p.nGlows; i++) {
                int j = i * SetFx.GLOW;
                painter.glow(x + (float) p.glows[j], y + (float) p.glows[j + 1], (float) p.glows[j + 2],
                        p.glows[j + 3] != 0 ? c2 : c1, (float) p.glows[j + 4] * a);
            }
        }
        for (int i = 0; i < p.nDots; i++) {
            int j = i * SetFx.DOT;
            if ((p.dots[j + 6] != 0) != front) continue;
            painter.px(x + (float) p.dots[j], y + (float) p.dots[j + 1], (float) p.dots[j + 2], (float) p.dots[j + 3],
                    p.dots[j + 4] != 0 ? c2 : c1, (float) p.dots[j + 5] * a);
        }
    }

    /** 오라는 땅에 깔린다: 스킬로 떠오르면 높이만큼 옅어진다 */
    static float auraFade(float y) { return Field.clamp(1 - y / 30, 0.3f, 1); }

    private void drawSkills(Canvas c, Field f) {
        if (f.shots.isEmpty() && f.skillFx.isEmpty() && f.hitFx.isEmpty() && f.hero.castT <= 0) return;
        painter.cv = c;
        painter.field = f;
        for (SkillFx.Shot sh : f.shots) SkillFx.drawShot(sh, painter);
        for (SkillFx.Fx fx : f.skillFx) {
            if (fx.broken) continue;
            painter.owner = fx.owner != null ? fx.owner : f.hero;
            try {
                SkillFx.drawFx(fx, painter);
            } catch (RuntimeException err) {
                // 그리다 잘못된 시전은 필드가 다음 프레임에 지운다 (필드는 계속 움직인다)
                android.util.Log.e("FieldRenderer", "skill draw " + fx.mech, err);
                fx.broken = true;
            }
        }
        painter.owner = null;
        bp.setAlpha(255);
        for (SkillFx.HitFx e : f.hitFx) {
            float u = e.t / e.life;
            if ("muzzle".equals(e.kind)) painter.glow(e.x, e.y, 5, e.color, 0.9f * (1 - u));
            else if ("mob".equals(e.kind)) StageFx.drawMobHit(e.x, e.y, e.color, u, painter);
            else SkillFx.drawShotHit(e.kind, e.x, e.y, e.color, u, painter);
        }
        Field.Hero h = f.hero;
        if (h.castT > 0 && !h.hidden) painter.glow(h.x, h.y + 10, 14, h.castColor, 0.6f * (h.castT / 0.35f));
        painter.cv = null;
    }

    /** 단계 몬스터 · 보스 스킬 (예고 · 효과 · 투사체 · 원거리 몬스터 힘 모으기), battle.js 의 drawStageFx */
    private void drawStage(Canvas c, Field f) {
        painter.cv = c;
        for (Field.Slime s : f.slimes) {
            if (s.dead) continue;
            if ("boss".equals(s.kind) && s.cast != null && "tele".equals(s.cast.phase) && s.skill != null) StageFx.drawTele(s, s.cast, s.skill, painter, W);
            if (s.aimT > 0) {
                float[] m = Field.mobMouth(s);
                painter.glow(m[0], m[1], 3 + 4 * (1 - s.aimT / Field.AIM_TIME), s.projColor, 0.55f);
            }
        }
        for (Field.Hazard z : f.hazards) StageFx.drawHazard(z, painter, W);
        for (Field.MobShot sh : f.mobShots) StageFx.drawMobShot(sh, painter);
        painter.cv = null;
    }

    /** 몬스터 그림 고르기 (battle.js 의 mobFrame): 통통 뛰는 체형은 납작 · 늘어남, 걷기 · 날기는 두 그림을 번갈아, 쏘거나 스킬을 쓸 때는 공격 그림 */
    String mobFrame(Field.Slime s) {
        boolean casting = s.cast != null && s.skill != null
                && ("tele".equals(s.cast.phase) || (!"charge".equals(s.skill.kind) && s.cast.t < Field.BOSS_RECOVER));
        if ("hop".equals(s.move)) {
            if (s.flash > 0 && archHas(s.arch, "hurt")) return "hurt";
            if (s.aimT > 0 || casting) return "atk";
            if (s.squash > 0) return "squash";
            if (!s.onGround || s.stretch > 0) return "stretch";
            return "idle";
        }
        if (s.aimT > 0 || casting) return "atk";
        if ("fly".equals(s.move)) return ((int) Math.floor((s.t + s.phase) * 7)) % 2 == 1 ? "move" : "idle";
        return s.walking ? (((int) Math.floor((s.t + s.phase) * 6)) % 2 == 1 ? "move" : "idle") : "idle";
    }

    private void drawMob(Canvas c, Field f, Field.Slime s) {
        SkillFx.Status st = s.st;
        if (st.frog > 0 && !s.dead) {
            // 변이의 저주: 잠깐 개구리
            painter.cv = c;
            painter.sprite("frog", s.onGround ? "f0" : "f1", s.x, s.y, s.face < 0, 1);
            if (s.flash > 0.06f) painter.glow(s.x, s.y + 3, 6, Color.WHITE, 0.6f);
            if (st.frog < 0.4f || st.frog > 2.7f) painter.glow(s.x, s.y + 4, 10, 0xffd8c8ff, 0.5f);
            painter.cv = null;
            if (f.time - s.lastHurt < 4 && s.hp < s.maxHp) drawBar(c, s.x, H - Math.round(s.y) - 10, 10, s.hp / Math.max(1, s.maxHp), 0xffff6d6d, 1);
            return;
        }
        // 얼음 · 기절: 굳은 그림
        String frame = st.freeze > 0 || st.stun > 0 ? "idle" : mobFrame(s);
        Bitmap spr = mob(s.color, s.arch, frame, s.face < 0, s.flash > 0.06f);
        int w = spr.getWidth() * s.size;
        int hh = spr.getHeight() * s.size;
        int x0 = Math.round(s.x - w / 2f);
        int y0 = H - hh - Math.round(s.y);
        String aura = "boss".equals(s.kind) && !s.dead && s.skill != null ? BossFx.stageAura(f.stage.n) : "";
        light.cv = c;
        if (!aura.isEmpty()) BossFx.aura(light, s.x, y0 + hh / 2f, H - 2, 32, f.time, aura, s.skill.color, 0xfffff3d0, false);
        if (s.dead) bp.setAlpha(Math.round(255 * Math.max(0, 1 - s.deadT / 0.25f)));
        dst.set(x0, y0, x0 + w, y0 + hh);
        c.drawBitmap(spr, null, dst, bp);
        // 왕관 · 뿔 (왕 · 보스)
        if ("king".equals(s.kind) || s.crown || s.horns) {
            int top = y0 + mobTop(s.arch, frame) * s.size;
            if (s.horns) {
                int k = s.size;
                int hx = Math.round(s.x);
                dst.set(hx - 6 * k, top - 3 * k, hx - 2 * k, top + 2 * k);
                c.drawBitmap(horn(false), null, dst, bp);
                dst.set(hx + 2 * k, top - 3 * k, hx + 6 * k, top + 2 * k);
                c.drawBitmap(horn(true), null, dst, bp);
            }
            if ("king".equals(s.kind) || s.crown) {
                Bitmap cr = sprite("crown");
                c.drawBitmap(cr, Math.round(s.x - cr.getWidth() / 2f), top - cr.getHeight() + 2, bp);
            }
        }
        bp.setAlpha(255);
        if (s.dead) return;
        if (!aura.isEmpty()) BossFx.aura(light, s.x, y0 + hh / 2f, H - 2, 32, f.time, aura, s.skill.color, 0xfffff3d0, true);
        painter.cv = c;
        SkillFx.drawStatus(s.x, s.y, Math.round(w * 0.7f), Math.round(hh * 0.85f), st, f.time + s.phase, painter);
        painter.cv = null;
        if ("boss".equals(s.kind)) {
            // 보스 체력바 + 이름 (머리 위)
            int by = y0 - 5;
            drawBar(c, s.x, by, 30, s.hp / Math.max(1, s.maxHp), s.skill != null ? s.skill.color : 0xffff4d6d, 2);
            sign(s.name, s.x, H - by + 3, 0xffffe9a8, 9);
        } else if (f.time - s.lastHurt < 4 && s.hp < s.maxHp) {
            drawBar(c, s.x, y0 - 3, 10 * s.size, s.hp / Math.max(1, s.maxHp), 0xffff6d6d, 1);
        }
    }

    /* ── 한글 글자 · 말풍선 · 번쩍임 · 장면 전환 (화면 픽셀) ─────────────── */

    private float devX(float x, int sx) {
        return ox + (x + sx) * S;
    }

    private float devY(float y, int sy) {
        return oy + (H - y + sy) * S;
    }

    /** 글자 크기 단위 (데스크톱의 기기 픽셀 배수 k 와 같은 역할) */
    private int k() {
        return Math.max(1, Math.round(density));
    }

    private void screenText(Canvas c, Field f, int sx, int sy) {
        int k = k();
        for (Field.Lbl l : f.labels) {
            if (l.t < 0) continue;
            float a = l.t > l.life - 0.5f ? (l.life - l.t) / 0.5f : 1;
            drawKo(c, l.text, devX(l.x, sx), devY(l.y, sy), l.color, Math.round(12 * k * l.size), a, true);
        }
        if (f.bubble != null) bubble(c, f.bubble, devX(f.hero.x, sx), devY(f.hero.y + 30, sy), k);
        for (Sign s : signs) drawKo(c, s.text, devX(s.x, sx), devY(s.y, sy), s.color, Math.round(s.px * k), 1, true);
    }

    private void effects(Canvas c, Field f) {
        int y0 = style == WALLPAPER ? oy : top;
        int y1 = style == WALLPAPER ? oy + H * S : top + height;
        if (f.flash > 0) {
            p.setColor(f.flashColor);
            p.setAlpha(Math.round(255 * Math.min(0.5f, f.flash)));
            c.drawRect(left, y0, left + width, y1, p);
        }
        if (f.fade > 0.01f) {
            p.setColor(0xff0d0b14);
            p.setAlpha(Math.round(255 * Math.min(1, f.fade)));
            // 배경화면도 던전 · 가는 길은 화면 전체를 채우므로, 그 장면에 드나드는 전환은 화면 전체를 어둡게
            if (wideFade) c.drawRect(left, top, left + width, top + height, p);
            else c.drawRect(left, y0, left + width, y1, p);
        }
        p.setAlpha(255);
    }

    private void drawKo(Canvas c, String text, float x, float y, int color, float px, float alpha, boolean stroke) {
        if (text == null || text.isEmpty()) return;
        int a = Math.round(255 * Math.max(0, Math.min(1, alpha)));
        if (a <= 0) return;
        ko.setTextSize(px);
        float lw = Math.max(3, Math.round(px / 4));
        float half = ko.measureText(text) / 2 + lw;
        float cx = Math.round(Math.max(left + half + 2, Math.min(left + width - half - 2, x)));
        float cy = Math.round(Math.max(top + px + 4, Math.min(top + height, y)));
        Paint.FontMetrics fm = ko.getFontMetrics();
        float base = cy - fm.descent;
        if (stroke) {
            ko.setStyle(Paint.Style.STROKE);
            ko.setStrokeWidth(lw);
            ko.setStrokeJoin(Paint.Join.ROUND);
            ko.setColor(INK);
            ko.setAlpha(a);
            c.drawText(text, cx, base, ko);
        }
        ko.setStyle(Paint.Style.FILL);
        ko.setColor(color);
        ko.setAlpha(a);
        c.drawText(text, cx, base, ko);
    }

    private void bubble(Canvas c, String text, float x, float y, int k) {
        float px = 12 * k;
        ko.setTextSize(px);
        ko.setStyle(Paint.Style.FILL);
        float tw = (float) Math.ceil(ko.measureText(text));
        float pad = 6 * k;
        float bw = tw + pad * 2;
        float bh = px + pad * 1.4f;
        float bx = Math.round(x - bw / 2);
        bx = Math.max(left + 4, Math.min(left + width - bw - 4, bx));
        float by = Math.round(y - bh - 6 * k);
        by = Math.max(top + 2 * k, by);
        p.setColor(INK);
        c.drawRect(bx - k * 2, by, bx + bw + k * 2, by + bh, p);
        c.drawRect(bx, by - k * 2, bx + bw, by + bh + k * 2, p);
        p.setColor(0xfffffaf0);
        c.drawRect(bx, by, bx + bw, by + bh, p);
        float tx = Math.max(bx + 8 * k, Math.min(bx + bw - 8 * k, Math.round(x)));
        p.setColor(INK);
        c.drawRect(tx - 3 * k, by + bh, tx + 3 * k, by + bh + 3 * k, p);
        c.drawRect(tx - k, by + bh + 3 * k, tx + k, by + bh + 5 * k, p);
        p.setColor(0xfffffaf0);
        c.drawRect(tx - k * 2, by + bh - k, tx + k * 2, by + bh + 2 * k, p);
        Paint.FontMetrics fm = ko.getFontMetrics();
        ko.setColor(0xff2a2633);
        ko.setTextAlign(Paint.Align.LEFT);
        c.drawText(text, bx + pad, by + bh / 2 + k - (fm.ascent + fm.descent) / 2, ko);
        ko.setTextAlign(Paint.Align.CENTER);
    }

    private void sign(String text, float x, float y, int color, float px) {
        Sign s = new Sign();
        s.text = text;
        s.x = x;
        s.y = y;
        s.color = color;
        s.px = px;
        signs.add(s);
    }

    /* ── 배경 (필드: 하늘 · 별/구름 · 언덕 · 풀밭, 배경화면은 땅 아래 흙까지) ─────────────── */

    private void background(Canvas c, Field f) {
        if (style == OVERLAY) return;
        if (style == WIDGET) {
            p.setColor(0x46ffffff);
            c.drawRect(left, groundY() - S, left + width, groundY(), p);
            return;
        }
        boolean night = isNight();
        // 사냥터 단계마다 풀밭 · 언덕 색이 다르다
        int[] ground = groundPalette(f.stage, night);
        String key = width + "x" + height + ":" + S + ":" + (ox - left) + ":" + (oy - top) + ":" + night + ":" + java.util.Arrays.toString(ground);
        if (bg == null || !key.equals(bgKey)) {
            bg = buildBackground(night, ground);
            bgKey = key;
        }
        c.drawBitmap(bg, left, top, null);
        if (night) {
            // 반짝이는 별
            for (int i = 0; i + 2 < twinkle.length; i += 3) {
                float a = (float) (0.5 + 0.5 * Math.sin(f.time * 2.2 + twinkle[i + 2]));
                p.setColor((twinkle[i + 2] & 1) == 0 ? Color.WHITE : 0xff7fe3ff);
                p.setAlpha(Math.round(60 + 195 * a));
                c.drawRect(left + twinkle[i], top + twinkle[i + 1], left + twinkle[i] + S, top + twinkle[i + 1] + S, p);
            }
            p.setAlpha(255);
        }
    }

    /** 땅에서 h 도트 위의 하늘색 (4도트 띠로 끊어서 도트 느낌) */
    static int skyColor(float hAbove, boolean night) {
        float hq = (float) Math.floor(hAbove / 4) * 4;
        int c0 = night ? 0xff3b3a6b : 0xffd8f1ff;
        int c1 = night ? 0xff1e1940 : 0xff7fc6ff;
        int c2 = night ? 0xff0f0d1f : 0xff3f8fe0;
        if (hq <= H) return mix(c0, c1, hq / H);
        return mix(c1, c2, Math.min(1, (hq - H) / 340f));
    }

    /** 먼 언덕 · 가까운 언덕 · 풀 · 밝은 풀 · 어두운 풀 (단계 배경 색, 없으면 원래 사냥터 색) */
    static int[] groundPalette(Field.StageInfo st, boolean night) {
        // 0 먼 언덕 · 1 가까운 언덕 · 2 풀밭 · 3 풀 밝은 줄 · 4 풀 그늘 · 5~7 배경화면의 땅 아래 흙 (바탕 · 알갱이 · 윗줄)
        int[] def = night
                ? new int[]{0xff2a2142, 0xff1f1934, 0xff2b6d3b, 0xff3f9b55, 0xff22552f, 0xff2b1d14, 0xff3b281c, 0xff1c130d}
                : new int[]{0xff9cc4e4, 0xff6fae7a, 0xff4f9a45, 0xff7ee07f, 0xff3f7f3a, 0xff5a3d26, 0xff7a5232, 0xff3b281c};
        if (st == null || st.grass == 0) return def;
        int[] day = {pick(st.far, def[0]), pick(st.hill, def[1]), st.grass, pick(st.light, def[3]), pick(st.dark, def[4])};
        int[] g;
        if (!night) g = day;
        else if (st.nGrass != 0) g = new int[]{pick(st.nFar, def[0]), pick(st.nHill, def[1]), st.nGrass, pick(st.nLight, def[3]), pick(st.nDark, def[4])};
        // 밤: 언덕은 밤하늘 실루엣 쪽으로, 풀밭은 어둡게
        else g = new int[]{mix(day[0], 0xff2a2142, 0.7f), mix(day[1], 0xff1f1934, 0.7f), mix(day[2], 0xff0f0d1f, 0.5f), mix(day[3], 0xff0f0d1f, 0.5f), mix(day[4], 0xff0f0d1f, 0.5f)};
        // 흙: 1단계는 원래 흙색, 다른 단계는 그 단계 풀 그늘색을 어둡게 (설원은 언 땅, 심연은 보랏빛 땅)
        int[] out = java.util.Arrays.copyOf(g, 8);
        if (st.n <= 1) {
            out[5] = def[5];
            out[6] = def[6];
            out[7] = def[7];
        } else {
            int shade = night ? 0xff0f0d1f : 0xff1a120c;
            out[5] = mix(g[4], shade, night ? 0.55f : 0.5f);
            out[6] = mix(g[4], shade, night ? 0.35f : 0.28f);
            out[7] = mix(g[4], 0xff000000, night ? 0.75f : 0.6f);
        }
        return out;
    }

    private static int pick(int v, int def) {
        return v != 0 ? v : def;
    }

    private Bitmap buildBackground(boolean night, int[] ground) {
        Bitmap b = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        Paint q = new Paint();
        q.setAntiAlias(false);
        int wx = ox - left;  // 세계 x=0 의 비트맵 위치
        int gy = oy - top + H * S;  // 땅 (세계 맨 아래 줄 아래 경계)
        // 하늘: 땅에서 위로 한 도트씩
        for (int k = 1; gy - (k - 1) * S > 0; k++) {
            q.setColor(skyColor(k - 1, night));
            c.drawRect(0, gy - k * S, width, gy - (k - 1) * S, q);
        }
        // 별 · 구름은 세계 좌표로 정해 두어서 앱 필드화면과 배경화면에 같은 자리에 보인다
        Random r = new Random(7);
        List<Integer> tw = new ArrayList<>();
        if (night) {
            for (int i = 0; i < 1400; i++) {
                int x = r.nextInt(W + 600) - 300;
                int hgt = 16 + r.nextInt(760);
                int px = wx + x * S;
                int py = gy - hgt * S;
                if (px < 0 || px >= width || py < 0 || py >= gy - 16 * S) continue;
                if (i % 3 == 0) {
                    tw.add(px);
                    tw.add(py);
                    tw.add(i);
                } else {
                    q.setColor(Color.argb(i % 5 == 0 ? 150 : 95, 255, 255, 255));
                    c.drawRect(px, py, px + S, py + S, q);
                }
            }
            // 달
            int mx = wx + (W - 34) * S;
            int my = gy - (H + 6) * S;
            if (style == WALLPAPER) my = gy - (H + 120) * S;
            if (my > 0) {
                q.setColor(0x33fff3c4);
                c.drawRect(mx - 2 * S, my - 2 * S, mx + 9 * S, my + 9 * S, q);
                q.setColor(0xfffff3c4);
                c.drawRect(mx, my, mx + 7 * S, my + 7 * S, q);
                q.setColor(0xffe7d79a);
                c.drawRect(mx + 4 * S, my + S, mx + 6 * S, my + 3 * S, q);
                c.drawRect(mx + S, my + 4 * S, mx + 3 * S, my + 5 * S, q);
            }
        } else {
            for (int i = 0; i < 60; i++) {
                int x = r.nextInt(W + 600) - 300;
                int hgt = 30 + r.nextInt(700);
                // 건너뛰는 구름도 난수를 같은 만큼 써야 화면 높이가 달라도(띠 · 배경화면) 구름이 같은 자리에 온다
                int cw = 10 + r.nextInt(10);
                int px = wx + x * S;
                int py = gy - hgt * S;
                if (py < 0 || py > gy - 26 * S) continue;
                q.setColor(0xddffffff);
                c.drawRect(px, py, px + cw * S, py + 3 * S, q);
                c.drawRect(px + 3 * S, py - 2 * S, px + (cw - 3) * S, py, q);
                q.setColor(0x55c9e6ff);
                c.drawRect(px, py + 2 * S, px + cw * S, py + 3 * S, q);
            }
        }
        // 먼 언덕 · 가까운 언덕 (세계 좌표)
        int far = ground[0];
        int near = ground[1];
        float hf = 10;
        float hn = 5;
        Random hr = new Random(11);
        int x0 = -(wx / S) - 2;
        int x1 = (width - wx) / S + 2;
        float[] farH = new float[x1 - x0 + 1];
        float[] nearH = new float[x1 - x0 + 1];
        for (int x = -400; x <= Math.max(x1, W + 400); x++) {
            hf = Math.max(6, Math.min(20, hf + (hr.nextFloat() - 0.48f) * 1.8f));
            hn = Math.max(2, Math.min(10, hn + (hr.nextFloat() - 0.5f) * 1.6f));
            if (x >= x0 && x <= x1) {
                farH[x - x0] = hf;
                nearH[x - x0] = hn;
            }
        }
        int grassTop = gy - 3 * S;
        for (int x = x0; x <= x1; x++) {
            int px = wx + x * S;
            q.setColor(far);
            c.drawRect(px, grassTop - Math.round(farH[x - x0]) * S, px + S, grassTop, q);
            q.setColor(near);
            c.drawRect(px, grassTop - Math.round(nearH[x - x0]) * S, px + S, grassTop, q);
        }
        // 풀밭: 세계 맨 아래 3줄 (용사 발이 닿는 곳)
        int grass = ground[2];
        int grassLight = ground[3];
        int grassDark = ground[4];
        q.setColor(grass);
        c.drawRect(0, grassTop, width, gy, q);
        q.setColor(grassLight);
        c.drawRect(0, grassTop, width, grassTop + S, q);
        q.setColor(grassDark);
        c.drawRect(0, gy - S, width, gy, q);
        for (int x = x0; x <= x1; x++) {
            if (Math.floorMod(x * 7 + 3, 11) != 0) continue;
            int px = wx + x * S;
            q.setColor(grassLight);
            c.drawRect(px, grassTop - S, px + S, grassTop, q);
            c.drawRect(px + S, grassTop - 2 * S, px + 2 * S, grassTop, q);
        }
        // 배경화면: 땅 아래 흙
        if (gy < height) {
            q.setColor(ground[5]);
            c.drawRect(0, gy, width, height, q);
            q.setColor(ground[6]);
            Random sr = new Random(5);
            for (int i = 0; i < (width / S) * 3; i++) {
                int x = sr.nextInt(Math.max(1, width / S)) * S;
                int y = gy + (2 + sr.nextInt(Math.max(1, (height - gy) / S))) * S;
                c.drawRect(x, y, x + S, y + S, q);
            }
            q.setColor(ground[7]);
            c.drawRect(0, gy, width, gy + S, q);
        }
        twinkle = new int[tw.size()];
        for (int i = 0; i < tw.size(); i++) twinkle[i] = tw.get(i);
        return b;
    }

    /* ── 장소 (여관 · 던전 가는 길 · 던전/보스 무대) — places.js 와 같은 그림 ─────────────── */

    private void rect(Canvas c, int color, float x, float y, float w, float h) {
        p.setColor(color);
        int rx = Math.round(x);
        int ry = Math.round(y);
        c.drawRect(rx, ry, rx + Math.round(w), ry + Math.round(h), p);
    }

    private void glow(Canvas c, float x, float y, float rad, int color) {
        if (rad <= 0) return;
        p.setShader(new RadialGradient(x, y, rad, color, color & 0x00ffffff, Shader.TileMode.CLAMP));
        c.drawRect(x - rad, y - rad, x + rad, y + rad, p);
        p.setShader(null);
    }

    private void frame(Canvas c, Field.Panel r) {
        rect(c, INK, r.x0 - 1, H - r.h - 1, r.w + 2, r.h + 1);
    }

    private void floorStrip(Canvas c, Field.Panel r, int floor, int line) {
        rect(c, floor, r.x0, H - 3, r.w, 3);
        rect(c, line, r.x0, H - 3, r.w, 1);
    }

    private void woodWall(Canvas c, Field.Panel r, int wall, int plank, int beam) {
        float top = H - r.h;
        rect(c, wall, r.x0, top, r.w, r.h);
        for (float x = r.x0 + 6; x < r.x1(); x += 9) rect(c, plank, x, top + 2, 1, r.h - 5);
        rect(c, beam, r.x0, top, r.w, 2);
    }

    private void door(Canvas c, float x, float fy, int inside, boolean light) {
        rect(c, 0xff3b281c, x - 1, fy - 17, 12, 17);
        rect(c, inside, x, fy - 16, 10, 16);
        if (light) glow(c, x + 5, fy - 8, 10, 0x59fff0b4);
        rect(c, 0xffffd447, x + 7, fy - 8, 1, 1);
    }

    private void drawInnRoom(Canvas c, Field.Panel r, float t, boolean night) {
        frame(c, r);
        woodWall(c, r, 0xff5c3f28, 0xff4e3521, 0xff3b281c);
        float top = H - r.h;
        float fy = H - 3;
        float[] L = Field.roomLayout(r);
        // 창문
        float wx = r.x0 + 46;
        float wy = top + 7;
        rect(c, 0xff3b281c, wx - 1, wy - 1, 16, 12);
        rect(c, night ? 0xff1e2a4a : 0xff8fd0ff, wx, wy, 14, 10);
        if (night) {
            rect(c, 0xfffff8d0, wx + 3, wy + 2, 1, 1);
            rect(c, 0xfffff8d0, wx + 10, wy + 6, 1, 1);
            rect(c, 0xffffe9a8, wx + 9, wy + 1, 2, 2);
        } else {
            rect(c, Color.WHITE, wx + 2, wy + 6, 5, 2);
            rect(c, Color.WHITE, wx + 9, wy + 3, 4, 1);
        }
        rect(c, 0xff3b281c, wx + 7, wy, 1, 10);
        rect(c, 0xff3b281c, wx, wy + 5, 14, 1);
        // 등불
        float lx = r.x0 + 80;
        float ly = top + 9;
        glow(c, lx + 1, ly + 2, 12 + (float) Math.sin(t * 4), 0x38ffd447);
        rect(c, 0xff3b281c, lx, ly - 4, 1, 4);
        rect(c, INK, lx - 2, ly - 1, 5, 6);
        rect(c, 0xffffd447, lx - 1, ly, 3, 4);
        // 침대
        float bx = L[0];
        float bw = L[1];
        rect(c, INK, bx - 1, fy - 9, bw + 2, 9);
        rect(c, 0xff7d4a22, bx, fy - 5, bw, 4);
        rect(c, 0xfff4f1ea, bx, fy - 8, bw - 2, 3);
        rect(c, 0xffc0504d, bx, fy - 8, bw - 13, 4);
        rect(c, 0xff9a3a38, bx, fy - 5, bw - 13, 1);
        rect(c, INK, bx + bw - 3, fy - 16, 5, 16);
        rect(c, 0xff7d4a22, bx + bw - 2, fy - 15, 3, 14);
        rect(c, Color.WHITE, bx + bw - 10, fy - 10, 7, 2);
        rect(c, 0xff5a3518, bx, fy - 1, 2, 1);
        // 계단 문 + 작은 계단
        door(c, L[2], fy, 0xff2a1c12, false);
        for (int i = 0; i < 4; i++) rect(c, 0xff6b4f33, L[2] + 1 + i * 2, fy - 3 - i * 3, 9 - i * 2, 1);
        floorStrip(c, r, 0xff8a6a45, 0xff6b4f33);
    }

    private void drawInnHall(Canvas c, Field.Panel r, float t) {
        frame(c, r);
        woodWall(c, r, 0xff6b4a2f, 0xff5a3d26, 0xff3b281c);
        float top = H - r.h;
        float fy = H - 3;
        float[] L = Field.hallLayout(r);
        door(c, L[3] + 2, fy, 0xffffe9a8, true);
        // 카운터
        float cx = L[0] + 16;
        rect(c, INK, cx - 1, fy - 13, 30, 13);
        rect(c, 0xff4a3020, cx, fy - 12, 28, 12);
        rect(c, 0xff8a5a33, cx - 1, fy - 14, 30, 2);
        rect(c, 0xffd9d2c3, cx + 4, fy - 17, 3, 3);
        rect(c, 0xffd9d2c3, cx + 20, fy - 17, 3, 3);
        rect(c, 0xffffd447, cx + 4, fy - 17, 3, 1);
        int[] bottles = {0xff4cd98a, 0xffb46cff, 0xffff6d6d, 0xff4aa8ff};
        for (int i = 0; i < 4; i++) rect(c, bottles[i], cx + 3 + i * 6, top + 8, 2, 4);
        rect(c, 0xff3b281c, cx, top + 12, 28, 1);
        // 등불 두 개
        for (float lx : new float[]{r.x0 + Math.round(r.w * 0.45f), r.x0 + Math.round(r.w * 0.75f)}) {
            glow(c, lx, top + 9, 11 + (float) Math.sin(t * 5 + lx), 0x40ffc85a);
            rect(c, 0xff3b281c, lx, top + 2, 1, 5);
            rect(c, 0xffffd447, lx - 1, top + 7, 3, 3);
        }
        // 식탁 + 의자
        float tx = L[2];
        rect(c, INK, tx - 13, fy - 11, 26, 3);
        rect(c, 0xffa0703a, tx - 12, fy - 10, 24, 2);
        rect(c, 0xff5a3d26, tx - 10, fy - 8, 2, 8);
        rect(c, 0xff5a3d26, tx + 8, fy - 8, 2, 8);
        for (float sx : new float[]{tx - 22, tx + 16}) {
            rect(c, INK, sx - 1, fy - 6, 8, 3);
            rect(c, 0xff7a5232, sx, fy - 5, 6, 1);
            rect(c, 0xff5a3d26, sx + 1, fy - 4, 1, 4);
            rect(c, 0xff5a3d26, sx + 4, fy - 4, 1, 4);
        }
        // 계단 (올라가는 쪽)
        for (int i = 0; i < 5; i++) rect(c, 0xff7a5a3a, L[4] + i * 2, fy - 3 - i * 3, 12 - i * 2, 3);
        floorStrip(c, r, 0xff7a5a3a, 0xff5a3d26);
    }

    private static float wrap(float v, float m) {
        return ((v % m) + m) % m;
    }

    /* ── 던전 무대 · 가는 길: 화면 끝까지 ─────────────── */

    /**
     * 던전 무대 · 가는 길을 그릴 범위 (세계 도트). 세계(216×56)는 정수 배율이라 화면 양옆 · 위에 빈칸이 남는데,
     * 필드화면 · 배경화면 · 위젯은 그 빈칸까지 보이는 영역 끝까지 채운다. 화면 위 용사는 다른 앱을 덜 가리게 세계 안만.
     * grow 0 이면 무대 칸(r) 그대로, 1 이면 끝까지 (가는 길이 용사 자리에서 커지는 동안은 그 사이).
     * 용사 · 보스 · 입구 자리는 계속 r 을 따른다 (그림 범위만 넓어짐).
     */
    Field.Panel stageExtent(Field.Panel r, float grow) {
        float x0;
        float x1;
        float y0;
        if (style == OVERLAY) {
            x0 = 0;
            x1 = W;
            y0 = 0;
        } else {
            // 흔들림(최대 2도트)에도 가장자리가 비지 않게 2도트 더
            x0 = (float) Math.floor((left - ox) / (float) S) - 2;
            x1 = (float) Math.ceil((left + width - ox) / (float) S) + 2;
            y0 = (float) Math.floor((top - oy) / (float) S) - 2;
        }
        x0 = Math.min(x0, r.x0);
        x1 = Math.max(x1, r.x1());
        y0 = Math.min(y0, H - r.h);
        float g = Math.max(0, Math.min(1, grow));
        ext.x0 = Math.round(r.x0 + (x0 - r.x0) * g);
        ext.w = Math.round(r.x1() + (x1 - r.x1()) * g) - ext.x0;
        ext.h = Math.round(r.h + ((H - y0) - r.h) * g);
        return ext;
    }

    /** 배경화면은 땅이 화면 80% 높이라 땅 아래가 보인다: 그 깊이 (도트, 다른 화면은 0) */
    private int belowGround() {
        if (style != WALLPAPER) return 0;
        return Math.max(0, (int) Math.ceil((top + height - oy) / (float) S) + 2 - H);
    }

    /** 스크롤되는 길 (r = 무대 칸: 표지판 · 입구 자리, e = 그리는 범위). 표지판이 보이면 표지판 x(도트)를, 아니면 NaN */
    private float drawRoad(Canvas c, Field.Panel r, Field.Panel e, float t, float scroll, int sky0, int sky1, int ground, float signX, float gateX, String gate, int accent) {
        frame(c, e);
        float top = H - r.h;
        float etop = H - e.h;
        c.save();
        c.clipRect(e.x0, etop, e.x1(), H);
        // 하늘색은 무대 칸 높이에 맞춘 그대로, 그 위로 넓힌 자리는 맨 위 색으로 이어진다
        p.setShader(new LinearGradient(0, top, 0, H, sky0, sky1, Shader.TileMode.CLAMP));
        c.drawRect(e.x0, etop, e.x1(), H, p);
        p.setShader(null);
        // 먼 산 (천천히) · 나무 (중간 속도): 세계에 고정된 간격으로 흘러가서, 그리는 범위가 커져도 자리가 튀지 않는다
        p.setColor(0x73281e46);
        float s1 = scroll * 0.25f;
        int n1 = (int) Math.floor(s1 / 30);
        float b1 = s1 - n1 * 30;
        for (int i = (int) Math.floor(e.x0 / 30) - 1; i * 30 - b1 < e.x1(); i++) {
            float mx = i * 30 - b1;
            path.reset();
            path.moveTo(mx, H - 6);
            path.lineTo(mx + 15, H - 22 - Math.floorMod(i + n1, 2) * 6);
            path.lineTo(mx + 30, H - 6);
            path.close();
            c.drawPath(path, p);
        }
        float s2 = scroll * 0.6f;
        float b2 = s2 - (float) Math.floor(s2 / 26) * 26;
        for (int i = (int) Math.floor(e.x0 / 26) - 1; i * 26 + 11 - b2 < e.x1(); i++) {
            float tx = i * 26 + 11 - b2;
            rect(c, 0xff3b281c, tx + 3, H - 12, 2, 7);
            rect(c, 0xff2f8f48, tx, H - 19, 8, 8);
            rect(c, 0xff62d46f, tx + 1, H - 18, 3, 2);
        }
        // 땅 + 길 점선
        rect(c, ground, e.x0, H - 5, e.w, 5);
        float d0 = wrap(-scroll, 10) - 8;
        for (float x = (float) Math.floor(e.x0 / 10) * 10 - 10 + d0; x < e.x1(); x += 10) rect(c, 0x59ffffff, x, H - 3, 4, 1);
        float out = Float.NaN;
        if (!Float.isNaN(signX)) {
            float sx = r.x0 + signX - scroll;
            if (sx > e.x0 - 30 && sx < e.x1() + 30) {
                rect(c, 0xff5a3d26, sx, H - 14, 2, 9);
                rect(c, INK, sx - 9, H - 21, 21, 8);
                rect(c, 0xffc9a06a, sx - 8, H - 20, 19, 6);
                rect(c, INK, sx + 12, H - 18, 2, 2);
                out = sx + 1;
            }
        }
        if (!Float.isNaN(gateX)) {
            float gx = r.x0 + gateX - scroll;
            if (gx < e.x1() + 40) drawGate(c, gx, H - 5, t, gate, accent);
        }
        c.restore();
        return out;
    }

    /** 입구: cave(요일 던전) · fort(레이드) · arena(필드 보스). x = 입구 가운데 */
    private void drawGate(Canvas c, float x, float fy, float t, String type, int accent) {
        if ("cave".equals(type)) {
            p.setColor(0xff6b6f80);
            path.reset();
            path.moveTo(x - 24, fy);
            path.lineTo(x - 18, fy - 22);
            path.lineTo(x - 4, fy - 30);
            path.lineTo(x + 12, fy - 27);
            path.lineTo(x + 24, fy - 14);
            path.lineTo(x + 28, fy);
            path.close();
            c.drawPath(path, p);
            rect(c, 0xff1a1028, x - 7, fy - 15, 14, 15);
            rect(c, 0xff1a1028, x - 5, fy - 17, 10, 2);
            int[][] spots = {{-14, -8}, {16, -6}, {8, -22}};
            for (int[] s : spots) {
                rect(c, accent, x + s[0], fy + s[1], 2, 3);
                glow(c, x + s[0] + 1, fy + s[1] + 1, 5, (accent & 0x00ffffff) | 0x55000000);
            }
            return;
        }
        if ("fort".equals(type)) {
            rect(c, INK, x - 23, fy - 29, 46, 29);
            rect(c, 0xff6a707f, x - 22, fy - 28, 44, 28);
            for (int i = 0; i < 5; i++) rect(c, 0xff6a707f, x - 22 + i * 10, fy - 32, 5, 4);
            for (float y = fy - 24; y < fy; y += 5) rect(c, 0xff4f5462, x - 22, y, 44, 1);
            rect(c, 0xff140c1c, x - 8, fy - 18, 16, 18);
            rect(c, 0xff140c1c, x - 6, fy - 20, 12, 2);
            for (float tx : new float[]{x - 15, x + 13}) {
                rect(c, 0xff3b281c, tx, fy - 16, 2, 5);
                int f = Math.sin(t * 12 + tx) > 0 ? 1 : 0;
                rect(c, 0xffff9f43, tx - f, fy - 20, 2 + f, 4);
                glow(c, tx + 1, fy - 18, 7, 0x66ff9f43);
            }
            return;
        }
        // arena: 나무 울타리 + 깃발
        for (int i = -3; i <= 3; i++) {
            if (i == 0) continue;
            rect(c, INK, x + i * 7 - 1, fy - 19, 5, 19);
            rect(c, 0xff8a5a33, x + i * 7, fy - 18, 3, 18);
        }
        rect(c, 0xff3b281c, x - 1, fy - 34, 2, 34);
        int wave = Math.round((float) Math.sin(t * 6));
        rect(c, INK, x + 1, fy - 34 + wave, 14, 9);
        rect(c, 0xffff4d6d, x + 2, fy - 33 + wave, 12, 7);
        rect(c, 0xffffd447, x + 5, fy - 31 + wave, 6, 3);
    }

    /**
     * 던전 · 보스 무대. r = 무대 칸 (보스 · 용사 자리, 보석 줄 · 횃불 높이의 기준), e = 그리는 범위 (화면 끝까지 넓힌 칸).
     * 하늘색은 무대 칸 높이에 맞춘 그대로 두고 그 위는 맨 위 색으로 이어서, 넓힌 자리도 같은 무대로 보이게 한다.
     */
    private void drawStage(Canvas c, Field.Panel r, Field.Panel e, float t, int sky0, int sky1, int ground, int accent, boolean boss) {
        frame(c, e);
        float top = H - r.h;
        float etop = H - e.h;
        p.setShader(new LinearGradient(0, top, 0, H, sky0, sky1, Shader.TileMode.CLAMP));
        c.drawRect(e.x0, etop, e.x1(), H, p);
        p.setShader(null);
        if (!boss) {
            // 동굴 천장 바위 (그리는 범위 맨 위에 매달림)
            p.setColor(0x40000000);
            for (float x = r.x0 + 12 * (float) Math.floor((e.x0 - r.x0) / 12); x < e.x1(); x += 12) {
                path.reset();
                path.moveTo(x, etop);
                path.lineTo(x + 6, etop + 6 + Math.floorMod(Math.round(x) * 7, 5));
                path.lineTo(x + 12, etop);
                path.close();
                c.drawPath(path, p);
            }
            // 반짝이는 보석: 무대 칸 줄(j = 0)은 원래 자리 그대로, 넓힌 양옆 · 위에도 같은 간격으로 (위쪽 줄은 엇갈려서)
            int i0 = (int) Math.floor((e.x0 - r.x0 - 20) / 24f);
            int i1 = (int) Math.ceil((e.x1() - r.x0) / 24f);
            int rows = Math.max(0, (int) Math.floor((top - etop) / 22f + 0.5f));
            int halo = (accent & 0x00ffffff) | 0x33000000;
            for (int j = 0; j <= rows; j++) {
                for (int i = i0; i <= i1; i++) {
                    float gx = r.x0 + 8 + i * 24 + Math.floorMod(i * 13 + j * 5, 9) + (j % 2) * 12;
                    float gy = top + 10 + Math.floorMod(i * 17 + j * 7, 12) - j * 22;
                    if (gx < e.x0 - 2 || gx > e.x1() || gy < etop + 9) continue;
                    // 위쪽 줄은 듬성듬성 (배경화면처럼 넓으면 별밭처럼 빽빽해지지 않게)
                    if (j > 0 && Math.floorMod(i * 7 + j * 3, 5) < 2) continue;
                    boolean on = Math.sin(t * 3 + i + j * 2.3) > 0.2;
                    rect(c, accent, gx, gy, 2, 3);
                    if (!on) continue;
                    // 위쪽 줄(배경화면은 화면 끝까지 여러 줄)은 가벼운 빛으로
                    if (j == 0) glow(c, gx + 1, gy + 1, 5, (accent & 0x00ffffff) | 0x66000000);
                    else rect(c, halo, gx - 1, gy - 1, 4, 5);
                }
            }
        } else {
            // 보스 무대: 기둥(그리는 범위 위까지) + 횃불(무대 칸 높이)
            float py = etop < top ? etop : top + 4;
            for (float px : new float[]{r.x0 + 6, r.x1() - 12}) {
                rect(c, 0x4d000000, px, py, 6, H - 4 - py);
                rect(c, 0x14ffffff, px + 1, py, 1, H - 4 - py);
                int f = Math.sin(t * 10 + px) > 0 ? 1 : 0;
                rect(c, 0xffff9f43, px + 2 - f, top + 2, 2 + f, 3);
                glow(c, px + 3, top + 4, 8, 0x59ff9f43);
            }
        }
        rect(c, ground, e.x0, H - 4, e.w, 4);
        rect(c, 0x40000000, e.x0, H - 4, e.w, 1);
        // 배경화면: 땅 아래도 무대 바닥색으로 (사냥터 흙이 비치지 않게)
        int below = belowGround();
        if (below > 0) {
            int deep = mix(ground, 0xff000000, 0.55f);
            rect(c, deep, e.x0, H, e.w, below);
            rect(c, 0x40000000, e.x0, H, e.w, 1);
            int grain = mix(ground, 0xff000000, 0.35f);
            for (float gx = 9 * (float) Math.floor(e.x0 / 9); gx < e.x1(); gx += 9) {
                for (int gy = H + 4; gy < H + below; gy += 7) {
                    int hsh = Math.floorMod(Math.round(gx) * 31 + gy * 17, 7);
                    if (hsh < 3) rect(c, grain, gx + hsh, gy, 1, 1);
                }
            }
        }
    }

    private void placeBack(Canvas c, Field f) {
        Field.Panel r = f.panel;
        if (r == null || "field".equals(f.scene)) return;
        float t = f.time;
        if ("inn".equals(f.scene)) {
            if ("room".equals(f.room)) {
                drawInnRoom(c, r, t, isNight());
                sign("2층 객실", r.x1() - 44, r.h - 10, 0xffffe9a8, 9);
            } else {
                drawInnHall(c, r, t);
                Field.Npc n = f.npc;
                if (n != null) {
                    Bitmap kp = keeper(n.walk && ((int) Math.floor(t * 6)) % 2 == 1, n.face < 0);
                    c.drawBitmap(kp, Math.round(n.x) - 7, H - 3 - kp.getHeight() + 1, bp);
                    if (n.carry) {
                        c.drawBitmap(sprite("tray"), Math.round(n.x) - 6 + n.face * 6, H - 3 - 13, bp);
                        c.drawBitmap(sprite("soup"), Math.round(n.x) - 5 + n.face * 6, H - 3 - 19, bp);
                    }
                }
                sign("여관 식당", r.x0 + r.w * 0.45f, 27, 0xffffe9a8, 9);
            }
            return;
        }
        if ("travel".equals(f.scene)) {
            Field.Seq q = f.seq;
            Field.Place pl = f.place;
            boolean night = isNight();
            float scroll = q != null ? q.scroll : 0;
            float signX = pl != null && q != null && q.signX > 0 ? q.signX : Float.NaN;
            float gateX = pl != null && q != null && q.gateX > 0 ? q.gateX : Float.NaN;
            // 가는 길: 용사 자리의 작은 칸에서 화면 끝까지 커진다 (돌아오는 길은 처음부터 끝까지 — 던전 무대에서 이어짐)
            Field.Panel e = stageExtent(r, f.travelGrow());
            float sx = drawRoad(c, r, e, t, scroll, night ? 0xff151a3a : 0xff7fc6ff, night ? 0xff3b3a6b : 0xffd8f1ff, 0xff4f8a3f,
                    signX, gateX, pl != null ? pl.gate : "cave", pl != null ? pl.accent : 0xffffd447);
            if (!Float.isNaN(sx) && pl != null) sign("→ " + pl.name, sx, 14, Color.WHITE, 8);
            if (q != null && "return".equals(q.kind)) sign("← 사냥터", r.x0 + r.w * 0.5f, r.h - 10, Color.WHITE, 9);
            return;
        }
        if ("dungeon".equals(f.scene)) {
            Field.Place pl = f.place;
            if (pl == null) return;
            // 던전 · 레이드 · 필드 보스 무대는 화면 끝까지 (양옆 · 채팅 줄 뒤 빈칸까지)
            drawStage(c, r, stageExtent(r, 1), t, pl.skyTop, pl.skyBottom, pl.ground, pl.accent, pl.boss);
            if (pl.boss) {
                if (!pl.dead || pl.deadT < 0.8f) {
                    // 공격 · 스킬마다 몸이 움직인다 (boss-moves.js bossMotion 과 같은 식), 쉬는 동안엔 앞뒤로 깡충
                    Field.Pose pose = f.bossPose(pl, (Field.wall() - pl.startAt) / 1000f, bossPose);
                    boolean art = !pl.bossArt.isEmpty();
                    Bitmap spr = art ? bossArt(pl.bossArt, pose.frame, pl.hurt > 0.06f)
                            : boss(pl.bossColor, pl.crown, pl.horns, pose.frame, (int) Math.floor(t * 10), pl.hurt > 0.06f);
                    float bh = Math.min(36, r.h - 10);
                    float k = bh / 18f;
                    int wide = Math.round(spr.getWidth() * k);
                    int size = Math.round(spr.getHeight() * k);
                    int bx = Math.round(pl.bossX + pose.dx - wide / 2f);
                    int by = H - 4 - size + Math.round(2 * k) - pose.dy;
                    if (pose.dy > 2) shadow(c, pl.bossX + pose.dx, pose.dy, 22);
                    boolean lit = !pl.dead && !pl.auraKind.isEmpty();
                    float ax = pl.bossX + pose.dx;
                    float ay = by + size / 2f + (art ? 0 : 5);
                    int aw = art ? 46 : 30;
                    light.cv = c;
                    if (lit) BossFx.aura(light, ax, ay, H - 4, aw, t, pl.auraKind, pl.auraA, pl.auraB, false);
                    bp.setAlpha(pl.dead ? Math.round(255 * Math.max(0, 1 - pl.deadT / 0.8f)) : 255);
                    dst.set(bx, by, bx + wide, by + size);
                    // 그림은 오른쪽을 본다: 용사 쪽(왼쪽)을 보게 좌우를 뒤집는다
                    boolean flip = Field.bossFace(f.hero.x, pl.bossX + pose.dx) < 0;
                    if (flip) {
                        c.save();
                        c.scale(-1, 1, bx + wide / 2f, 0);
                    }
                    c.drawBitmap(spr, null, dst, bp);
                    if (flip) c.restore();
                    bp.setAlpha(255);
                    if (lit) BossFx.aura(light, ax, ay, H - 4, aw, t, pl.auraKind, pl.auraA, pl.auraB, true);
                }
                drawBar(c, r.x0 + r.w / 2, Math.round(H - r.h + 3), Math.round(r.w * 0.55f), pl.hp > 0 ? pl.left / pl.hp : 0, 0xffff4d6d, 2);
                float now = (Field.wall() - pl.startAt) / 1000f;
                float clock = now < 0 ? pl.T : Math.max(0, pl.T - now);
                sign(pl.bossName + " · " + (int) (clock / 60) + ":" + String.format(Locale.ROOT, "%02d", (int) (clock % 60)), r.x0 + r.w / 2, r.h - 12, Color.WHITE, 8);
            } else {
                sign(pl.name, r.x0 + r.w / 2, r.h - 10, Color.WHITE, 9);
            }
        }
    }

    /* ── 보스 스킬 효과 (battle.js 의 drawBossFx 와 같은 그림) ─────────────── */

    private void px(Canvas c, float x, float y, float w, float h, int color, float a) {
        if (w <= 0 || h <= 0 || a <= 0) return;
        p.setColor(color);
        p.setAlpha(Math.round(Color.alpha(color) * Math.min(1, a)));
        int rx = Math.round(x);
        int ry = Math.round(y);
        c.drawRect(rx, ry, rx + Math.max(1, Math.round(w)), ry + Math.max(1, Math.round(h)), p);
        p.setAlpha(255);
    }

    private void softGlow(Canvas c, float x, float y, float r, int color, float a) {
        if (a <= 0 || r <= 0) return;
        p.setColor(Color.WHITE);
        glow(c, x, y, r, (color & 0x00ffffff) | (Math.round(255 * Math.min(1, a)) << 24));
    }

    /** 보스 빛 (BossFx): 겹칠수록 밝아지는 빛 */
    private final class Light implements BossFx.Pen {
        final Paint add = new Paint();
        Canvas cv;
        Field f;
        Field.Skill def;

        Light() {
            add.setXfermode(new android.graphics.PorterDuffXfermode(android.graphics.PorterDuff.Mode.ADD));
        }

        @Override
        public void px(double x, double y, double w, double h, int color, double a) {
            FieldRenderer.this.px(cv, (float) x, (float) y, (float) w, (float) h, color, (float) a);
        }

        @Override
        public void glow(double x, double y, double r, int color, double a) {
            if (a <= 0 || r <= 0) return;
            int c0 = (color & 0x00ffffff) | ((int) Math.round(255 * Math.min(1, a)) << 24);
            add.setShader(new RadialGradient((float) x, (float) y, (float) r, c0, color & 0x00ffffff, Shader.TileMode.CLAMP));
            cv.drawRect((float) (x - r), (float) (y - r), (float) (x + r), (float) (y + r), add);
            add.setShader(null);
        }

        @Override
        public int tint(int i) {
            return f.fxColor(def, i);
        }
    }

    private final Light light = new Light();

    /** 땅을 타고 왼쪽으로 밀려가는 충격파 (u = 0~1) */
    private void shockFront(Canvas c, float bx, float gy, float lo, float u, int col) {
        if (u <= 0 || u >= 1) return;
        float front = bx - 8 - (bx - 8 - (lo - 10)) * u;
        float a = 1 - u * 0.7f;
        light.glow(front, gy - 6, 14, col, a * 0.8f);
        for (int j = 0; j < 18; j++) px(c, front + Math.round(j * j * 0.05f), gy - 1 - j, 3, 1, j % 5 != 0 ? col : Color.WHITE, a * (1 - j / 20f));
        px(c, front, gy - 1, bx - 8 - front, 1, col, a * 0.5f);
    }

    private void rainDrop(Canvas c, String shape, float x, float y, int col) {
        switch (shape) {
            case "snow": px(c, x, y, 1, 1, Color.WHITE, 1); px(c, x - 1, y + 1, 3, 1, col, 0.7f); px(c, x, y + 2, 1, 1, Color.WHITE, 0.8f); break;
            case "blade": px(c, x, y - 5, 1, 5, 0xffeef3fa, 1); px(c, x - 1, y - 6, 3, 1, 0xff8a5a33, 1); px(c, x, y - 7, 1, 1, 0xffffd447, 1); break;
            case "coin": px(c, x - 1, y - 1, 3, 3, 0xffffd447, 1); px(c, x, y, 1, 1, 0xfffff3a8, 1); px(c, x - 1, y + 1, 3, 1, 0xffc28a14, 1); break;
            case "star": px(c, x - 1, y, 3, 1, col, 1); px(c, x, y - 1, 1, 3, col, 1); px(c, x, y - 5, 1, 3, col, 0.35f); break;
            default: px(c, x, y - 2, 1, 3, col, 1); px(c, x, y - 3, 1, 1, col, 0.5f);
        }
    }

    private void pillarShape(Canvas c, String shape, float x, float gy, int hgt, int col, float mt) {
        switch (shape) {
            case "spike": {
                for (int j = 0; j < hgt; j++) {
                    int w = Math.max(1, Math.round(5 * (1 - j / (float) (hgt + 1))));
                    px(c, x - w / 2, gy - 1 - j, w, 1, col, 1);
                }
                px(c, x, gy - hgt + 2, 1, Math.max(1, hgt - 4), Color.WHITE, 0.45f);
                break;
            }
            case "flame": {
                px(c, x - 2, gy - hgt, 5, hgt, col, 1);
                px(c, x - 1, gy - hgt + 2, 3, Math.max(1, hgt - 2), 0xffffd447, 1);
                px(c, x - 1 + (((int) Math.floor(mt * 20)) % 2), gy - hgt - 2, 2, 2, 0xffffd447, 1);
                softGlow(c, x, gy - hgt / 2f, 8, col, 0.4f);
                break;
            }
            case "tentacle": {
                for (int j = 0; j < hgt; j++) {
                    int xo = Math.round((float) Math.sin(j * 0.45f + mt * 14) * 1.5f);
                    int w = j > hgt - 3 ? 1 : 3;
                    px(c, x - w / 2 + xo, gy - 1 - j, w, 1, col, 1);
                }
                break;
            }
            case "hand": {
                px(c, x - 1, gy - hgt, 3, hgt, col, 1);
                px(c, x - 3, gy - hgt, 7, 2, col, 1);
                int[][] fingers = {{-3, 3}, {-1, 4}, {1, 4}, {3, 3}};
                for (int[] fg : fingers) px(c, x + fg[0], gy - hgt - fg[1], 1, fg[1], col, 1);
                px(c, x, gy - hgt + 3, 1, 1, 0xffff4d6d, 1);
                break;
            }
            default:
                px(c, x - 2, gy - hgt, 5, hgt, col, 1);
        }
    }

    /** 보스 스킬 효과: 용사 · 파티원 쪽으로 날아가거나 쏟아지거나 솟는다 */
    private void drawBossFx(Canvas c, Field f) {
        Field.Place pl = f.place;
        if (!"dungeon".equals(f.scene) || pl == null || !pl.boss || pl.move == null || !pl.move.skill || pl.move.def == null || f.panel == null) return;
        float t = (Field.wall() - pl.startAt) / 1000f;
        Field.Move m = pl.move;
        Field.Skill def = m.def;
        float mt = t - m.sec;
        int col = f.fxColor(def, 0);
        float gy = H - 4;
        int top = Math.round(H - f.panel.h + 2);
        Field.Pose pose = f.bossPose(pl, t, bossPose);
        float bx = pl.bossX + pose.dx;
        float[] xs = new float[f.allies.size() + 1];
        xs[0] = f.hero.x;
        for (int i = 0; i < f.allies.size(); i++) xs[i + 1] = f.allies.get(i).x;
        float lo = Float.MAX_VALUE;
        float hi = -Float.MAX_VALUE;
        for (float x : xs) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
        // 범위: 파티가 선 자리를 넉넉히 덮는다 (보스 몸 앞까지)
        lo -= 20;
        hi = Math.max(lo + 44, Math.min(bx - 20, hi + 14));
        float[] spots = new float[6];
        for (int i = 0; i < 6; i++) spots[i] = lo + 4 + ((hi - lo - 8) * i) / 5f;
        light.cv = c;
        light.f = f;
        light.def = def;
        BossFx.area(light, lo, hi, bx, gy - 18 - pose.dy, gy, top, mt, BossFx.burstAt(def.fx));
        switch (def.fx) {
            case "orb": {
                for (int i = 0; i < (def.big ? 1 : 6); i++) {
                    float u = (mt - 0.7f - i * 0.04f) / 0.4f;
                    if (u < 0 || u >= 1) continue;
                    float tx = def.big ? (lo + hi) / 2 : spots[(i * 5) % 6];
                    float x = bx - 9 + (tx - (bx - 9)) * u;
                    float y = gy - 10 + 2 * u - (float) Math.sin(u * Math.PI) * 16;
                    if ("spear".equals(def.shape)) {
                        light.glow(x, y, 8, col, 0.7f);
                        px(c, x - 4, y - 1, 9, 2, col, 1);
                        px(c, x - 6, y, 3, 1, Color.WHITE, 1);
                        px(c, x + 3, y - 1, 2, 3, col, 0.6f);
                    } else {
                        int r = def.big ? 6 : 3;
                        light.glow(x, y, r * 3.5f, col, 0.9f);
                        light.glow(x + r * 2, y - 1, r * 2, col, 0.5f);
                        px(c, x - r, y - r, r * 2, r * 2, col, 1);
                        px(c, x - r / 2f, y - r / 2f, r, r, Color.WHITE, 0.8f);
                    }
                }
                break;
            }
            case "rain": {
                if (mt > 0.3f && mt < 1.3f) px(c, lo - 6, top, hi - lo + 12, 2, col, 0.3f);
                for (int i = 0; i < 30; i++) {
                    float u = (mt - 0.7f - ((i * 7) % 10) * 0.035f) / 0.38f;
                    if (u < 0 || u > 1) continue;
                    if (i % 3 == 0) light.glow(lo + (((i * 53) % 97) / 97f) * (hi - lo), top + (gy - top) * u, 7, col, 0.6f);
                    rainDrop(c, def.shape, Math.round(lo + (((i * 53) % 97) / 97f) * (hi - lo)), top + (gy - top) * u, col);
                }
                break;
            }
            case "pillar": {
                float rise = mt < 0.85f ? 0 : mt < 1.0f ? (mt - 0.85f) / 0.15f : mt < 1.35f ? 1 : mt < 1.5f ? 1 - (mt - 1.35f) / 0.15f : 0;
                for (float x0 : spots) {
                    int x = Math.round(x0);
                    if (mt > 0.35f && mt < 0.9f && ((int) Math.floor(mt * 12)) % 2 == 1) px(c, x - 4, gy - 1, 9, 1, col, 1);
                    int hgt = Math.round(30 * rise);
                    if (hgt > 0) light.glow(x, gy - hgt / 2f, 13, col, 0.55f * rise);
                    if (hgt > 0) pillarShape(c, def.shape, x, gy, hgt, col, mt);
                }
                break;
            }
            case "bolt": {
                if (mt > 0.2f && mt < 1.4f) px(c, lo - 4, top, hi - lo + 8, 3, 0xff2a2a40, 0.75f);
                if (mt >= 0.95f && mt < 1.3f && ((int) Math.floor(mt * 30)) % 3 != 2) {
                    for (int i = 0; i < spots.length; i++) {
                        int x0 = Math.round(spots[i]);
                        light.glow(x0, (top + gy) / 2, 12, col, 0.35f);
                        int cx = x0;
                        for (int y = top + 3; y < gy; y += 3) {
                            int nx = x0 + (((y * 7 + i * 3 + (int) Math.floor(mt * 20)) % 5) - 2);
                            px(c, Math.min(cx, nx), y, Math.abs(nx - cx) + 1, 1, col, 1);
                            px(c, nx - 1, y, 3, 3, col, 0.5f);
                            px(c, nx, y, 1, 3, Color.WHITE, 1);
                            cx = nx;
                        }
                        light.glow(x0, gy - 2, 12, col, 0.9f);
                    }
                }
                break;
            }
            case "beam": {
                if (mt < 0.8f || mt >= 1.4f) break;
                float u = Field.clamp((mt - 0.8f) / 0.12f, 0, 1);
                float x1 = bx - 10;
                float end = x1 - (x1 - (lo - 4)) * u;
                float y = gy - 11 - pose.dy;
                for (float x = end; x < x1; x += 14) light.glow(x, y, 15, col, 0.55f);
                if ("zigzag".equals(def.shape)) {
                    float yy = y;
                    for (int x = Math.round(end); x < x1; x += 2) {
                        float ny = y + (((x * 5 + (int) Math.floor(mt * 25)) % 5) - 2);
                        px(c, x, Math.min(yy, ny), 2, Math.abs(ny - yy) + 1, col, 1);
                        yy = ny;
                    }
                    softGlow(c, end, y, 6, col, 0.6f);
                } else {
                    int k = 0;
                    for (int x = Math.round(end); x < x1; x += 4, k++) px(c, x, y - 1, Math.min(4, x1 - x), 3, f.fxColor(def, k), 1);
                    px(c, end, y - 4, x1 - end, 9, col, 0.35f);
                    px(c, end, y - 1, x1 - end, 3, Color.WHITE, 0.85f);
                }
                break;
            }
            case "wave": {
                if (mt < 0.7f || mt >= 1.55f) break;
                float u = Field.clamp((mt - 0.7f) / 0.7f, 0, 1);
                float x1 = bx - 10;
                float front = x1 - (x1 - (lo - 14)) * u;
                float a = mt > 1.4f ? 1 - (mt - 1.4f) / 0.15f : 1;
                for (int x = Math.round(front); x < x1; x++) {
                    float d = x - front;
                    int hgt = Math.max(2, Math.round((d < 14 ? 18 - d * 0.85f : 6) + (float) Math.sin((x + mt * 40) * 0.35f) * 1.5f));
                    px(c, x, gy - hgt, 1, hgt, col, a * 0.85f);
                    px(c, x, gy - hgt, 1, 2, Color.WHITE, a * 0.7f);
                }
                light.glow(front + 5, gy - 10, 20, col, 0.7f * a);
                break;
            }
            case "cloud": {
                if (mt < 0.6f || mt >= 1.8f) break;
                float a = (mt < 0.85f ? (mt - 0.6f) / 0.25f : mt > 1.55f ? (1.8f - mt) / 0.25f : 1) * 0.6f;
                for (int i = 0; i < 5; i++) {
                    float x = lo + (hi - lo) * (i / 4f) + (float) Math.sin(mt * 3 + i) * 3;
                    float y = gy - 20 + (i % 2) * 3;
                    light.glow(x, y + 6, 16, col, a * 0.7f);
                    px(c, x - 4, y - 1, 9, 3, col, a);
                    px(c, x - 2, y - 3, 5, 7, col, a);
                }
                int span = Math.max(1, Math.round(hi - lo));
                for (int j = 0; j < 10; j++) px(c, lo + ((j * 29) % span), gy - 16 + ((mt * 22 + j * 5) % 14), 1, 1, col, a + 0.3f);
                break;
            }
            case "shock": {
                if (mt > 0.5f && mt < 1.3f) {
                    for (int k = 0; k < 7; k++) px(c, bx - 12 + k * 4, top, 1, gy - top - 6, col, 0.2f + 0.15f * (float) Math.sin(mt * 20 + k));
                }
                shockFront(c, bx, gy, lo, (mt - 0.9f) / 0.45f, col);
                break;
            }
            case "pool": {
                if (mt < 0.8f || mt >= 1.8f) break;
                float u = Field.clamp((mt - 0.8f) / 0.25f, 0, 1);
                float a = mt > 1.6f ? (1.8f - mt) / 0.2f : 1;
                float w = (hi - lo + 8) * u;
                float cx = (lo + hi) / 2;
                for (int j = 0; j < 4; j++) light.glow(cx + ((j - 1.5f) * w) / 4, gy - 2, 14, col, 0.5f * a);
                px(c, cx - w / 2, gy - 1, w, 2, col, a);
                px(c, cx - w / 2 + 2, gy - 2, w - 4, 1, col, a * 0.7f);
                int span = Math.max(1, Math.round(w));
                for (int j = 0; j < 6; j++) {
                    if ((((int) Math.floor(mt * 6)) + j) % 3 == 0) {
                        px(c, cx - w / 2 + ((j * 31) % span), gy - 3 - ((((int) Math.floor(mt * 8)) + j) % 3), 1, 1, Color.WHITE, a);
                    }
                }
                break;
            }
            case "slam": shockFront(c, bx, gy, lo, (mt - 1.0f) / 0.45f, col); break;
            case "dash": shockFront(c, bx, gy, lo, (mt - 0.95f) / 0.4f, col); break;
            default: break;
        }
        p.setAlpha(255);
    }

    private void placeFront(Canvas c, Field f) {
        if (!"inn".equals(f.scene) || !"hall".equals(f.room) || f.food == null || f.panel == null) return;
        int tableX = Math.round(Field.hallLayout(f.panel)[2]);
        int fy = H - 3 - 11;
        if (f.food[0] > 0) {
            c.drawBitmap(sprite("soup"), tableX - 9, fy - 6, bp);
            if (((int) Math.floor(f.time * 3)) % 2 == 1) {
                rect(c, 0x80ffffff, tableX - 6, fy - 10, 1, 2);
                rect(c, 0x80ffffff, tableX - 3, fy - 11, 1, 2);
            }
        }
        if (f.food[1] > 0) {
            Bitmap m = sprite("meat");
            int w = Math.max(1, Math.round(m.getWidth() * f.food[1]));
            src.set(0, 0, w, m.getHeight());
            dst.set(tableX + 1, fy - 6, tableX + 1 + w, fy - 6 + m.getHeight());
            c.drawBitmap(m, src, dst, bp);
        }
    }

    /** 붕대: 이마를 두른 흰 띠 + 반창고 (누워 있으면 세로) */
    private void drawBandage(Canvas c, Field.Hero h, int fx, int lift) {
        boolean flip = h.face < 0;
        int x0 = Math.round(h.x) - fx;
        int y0 = H - 24 - Math.round(h.y) - lift;
        if ("sleep".equals(h.state)) {
            for (int y = 12; y <= 17; y++) rect(c, Color.WHITE, x0 + mirror(17, flip), y0 + y, 1, 1);
            rect(c, 0xffff6d6d, x0 + mirror(17, flip), y0 + 14, 1, 1);
            return;
        }
        for (int x = 11; x <= 21; x++) rect(c, Color.WHITE, x0 + mirror(x, flip), y0 + 12, 1, 1);
        rect(c, 0xffff6d6d, x0 + mirror(18, flip), y0 + 12, 1, 1);
        rect(c, 0xffffe2c4, x0 + mirror(19, flip), y0 + 16, 2, 1);
    }

    private static int mirror(int x, boolean flip) {
        return flip ? 31 - x : x;
    }

    /** 자는 동안 이불을 덮는다 (다리 쪽) */
    private void drawBlanket(Canvas c, Field.Panel r) {
        int bedX = Math.round(Field.roomLayout(r)[0]);
        int fy = H - 3;
        rect(c, INK, bedX - 1, fy - 12, 19, 7);
        rect(c, 0xffc0504d, bedX, fy - 11, 17, 6);
        rect(c, 0xffe0706d, bedX, fy - 11, 17, 1);
    }

    private void shadow(Canvas c, float x, float y, float w) {
        float a = Math.max(0.06f, Math.min(0.28f, 0.28f - y * 0.006f));
        int ww = Math.max(2, Math.round(w * (1 - Math.min(0.5f, y / 60))));
        p.setColor(Color.argb(Math.round(a * 255), 0, 0, 0));
        int x0 = Math.round(x - ww / 2f);
        c.drawRect(x0, H - 1, x0 + ww, H, p);
    }

    private void drawBar(Canvas c, float x, int y, int w, float ratio, int color, int h) {
        int x0 = Math.round(x - w / 2f);
        rect(c, INK, x0 - 1, y - 1, w + 2, h + 2);
        rect(c, 0xff3a2340, x0, y, w, h);
        rect(c, color, x0, y, Math.max(0, Math.round(w * Math.max(0, Math.min(1, ratio)))), h);
    }

    /* ── 도트 그림 (1배, 캐시) ─────────────────────────────── */

    private static Bitmap cached(String key) {
        synchronized (CACHE) {
            return CACHE.get(key);
        }
    }

    private static Bitmap keep(String key, Bitmap b) {
        synchronized (CACHE) {
            CACHE.put(key, b);
        }
        return b;
    }

    private Bitmap rows(String key, JSONArray rows, JSONObject pal, boolean flip) {
        Bitmap b = cached(key);
        if (b != null) return b;
        return keep(key, PixelArt.render(rows == null ? new JSONArray().put(".") : rows, PixelArt.palette(pal), 1, flip));
    }

    private static Bitmap white(String key, Bitmap srcBmp) {
        return tinted(key, srcBmp, Color.WHITE);
    }

    /** 한 색으로 칠한 그림 (번쩍임 · 잔상 · 분신) */
    private static Bitmap tinted(String key, Bitmap srcBmp, int color) {
        Bitmap b = cached(key);
        if (b != null) return b;
        Bitmap out = Bitmap.createBitmap(srcBmp.getWidth(), srcBmp.getHeight(), Bitmap.Config.ARGB_8888);
        Paint wp = new Paint();
        wp.setColorFilter(new PorterDuffColorFilter(color, PorterDuff.Mode.SRC_IN));
        new Canvas(out).drawBitmap(srcBmp, 0, 0, wp);
        return keep(key, out);
    }

    /**
     * 그림 둘레 테두리 (한 색, sprite-canvas.js outlineCanvas 와 같은 방식): 한 색으로 칠한 그림을 상하좌우로 1도트씩 밀어 깐 뒤
     * 그림 자리는 비운다. 결과는 사방 1도트 큰 그림 → (그림 x - 1, 그림 y - 1)에 그린다 (풀세트 이펙트 테두리)
     */
    private static Bitmap outline(String key, Bitmap srcBmp, int color) {
        Bitmap b = cached(key);
        if (b != null) return b;
        Bitmap out = Bitmap.createBitmap(srcBmp.getWidth() + 2, srcBmp.getHeight() + 2, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(out);
        Paint tp = new Paint();
        tp.setColorFilter(new PorterDuffColorFilter(color | 0xff000000, PorterDuff.Mode.SRC_IN));
        cv.drawBitmap(srcBmp, 0, 1, tp);
        cv.drawBitmap(srcBmp, 2, 1, tp);
        cv.drawBitmap(srcBmp, 1, 0, tp);
        cv.drawBitmap(srcBmp, 1, 2, tp);
        Paint cut = new Paint();
        cut.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.DST_OUT));
        cv.drawBitmap(srcBmp, 1, 1, cut);
        return keep(key, out);
    }

    /** 스킬 그림 (sprites.json 의 skillArt = skill-art.js, 데스크톱 필드와 같은 그림). (x, y) = 그림 아래 가운데(발밑) */
    void skillArt(Canvas c, String name, String frame, float x, float y, boolean flip, float a) {
        JSONObject all = data().optJSONObject("skillArt");
        JSONObject art = all == null ? null : all.optJSONObject(name);
        JSONObject frames = art == null ? null : art.optJSONObject("frames");
        if (frames == null || frames.length() == 0 || a <= 0.01f) return;
        String fk = frames.has(frame) ? frame : frames.keys().next();
        Bitmap spr = rows("sk|" + name + "|" + fk + "|" + flip, frames.optJSONArray(fk), art.optJSONObject("pal"), flip);
        float w = (float) art.optDouble("w", spr.getWidth());
        float ax = (float) art.optDouble("ax", w / 2);
        int h = art.optInt("h", spr.getHeight());
        bp.setAlpha(Math.round(255 * Math.min(1, a)));
        c.drawBitmap(spr, Math.round(x - (flip ? w - ax : ax)), H - Math.round(y) - h, bp);
        bp.setAlpha(255);
    }

    /** 시전한 쪽(용사 · 파티원) 모습: 잔상 · 분신 (color = ORIGINAL 이면 본래 색, 아니면 한 색) */
    void ownerSprite(Canvas c, Field f, Object owner, float x, float y, boolean flip, int color, float a, String pose) {
        if (a <= 0.01f) return;
        boolean ally = owner instanceof Field.Ally;
        JSONObject gear = ally ? ((Field.Ally) owner).gear : f.gear;
        Bitmap spr = PixelArt.hero(ctx, pose, gear, 1, flip);
        if (color != SkillFx.ORIGINAL) {
            spr = tinted("ht|" + pose + "|" + PixelArt.gearSig(gear) + "|" + PixelArt.weaponType(gear) + "|" + flip + "|" + color, spr, color);
        }
        bp.setAlpha(Math.round(255 * Math.min(1, a)));
        c.drawBitmap(spr, Math.round(x) - (flip ? 15 : 16), H - 24 - Math.round(y) - (ally ? 4 : 0), bp);
        bp.setAlpha(255);
    }

    private JSONObject data() {
        return PixelArt.data(ctx);
    }

    private Bitmap hero(Field f, String pose, boolean flip, boolean flash) {
        Bitmap b = PixelArt.hero(ctx, pose, f.gear, 1, flip);
        if (!flash) return b;
        return white("hw|" + pose + "|" + PixelArt.gearSig(f.gear) + "|" + PixelArt.weaponType(f.gear) + "|" + flip, b);
    }

    private Bitmap slime(String color, String frame, boolean flip, boolean flash) {
        Bitmap b = PixelArt.slime(ctx, frame, color, 1, flip);
        if (!flash) return b;
        return white("sw|" + color + "|" + frame + "|" + flip, b);
    }

    /** 체형 그림 묶음 (sprites.json 의 monsters.archs) */
    private JSONObject arch(String arch) {
        JSONObject mons = data().optJSONObject("monsters");
        JSONObject archs = mons == null ? null : mons.optJSONObject("archs");
        if (archs == null) return null;
        JSONObject a = archs.optJSONObject(arch);
        return a != null ? a : archs.optJSONObject("slime");
    }

    private boolean archHas(String arch, String frame) {
        JSONObject a = arch(arch);
        JSONObject fr = a == null ? null : a.optJSONObject("frames");
        return fr != null && fr.has(frame);
    }

    /** 몬스터 색 (몬스터마다 정한 색, 없으면 슬라임 색) */
    private JSONObject mobPal(String key) {
        JSONObject mons = data().optJSONObject("monsters");
        JSONObject pals = mons == null ? null : mons.optJSONObject("pals");
        JSONObject pl = pals == null || key == null ? null : pals.optJSONObject(key);
        if (pl != null) return pl;
        JSONObject sl = data().optJSONObject("slime");
        JSONObject colors = sl == null ? null : sl.optJSONObject("colors");
        if (colors == null) return null;
        pl = key == null ? null : colors.optJSONObject(key);
        return pl != null ? pl : colors.optJSONObject("green");
    }

    /** 사냥터 몬스터 그림 (체형 그림 × 몬스터 색). flash = 맞았을 때 하얗게 */
    private Bitmap mob(String key, String arch, String frame, boolean flip, boolean flash) {
        String ck = "mb|" + key + "|" + arch + "|" + frame + "|" + flip;
        Bitmap b = cached(ck);
        if (b == null) {
            JSONObject a = arch(arch);
            JSONObject fr = a == null ? null : a.optJSONObject("frames");
            JSONArray rowsArr = fr == null ? null : fr.optJSONArray(frame);
            if (rowsArr == null && fr != null) rowsArr = fr.optJSONArray("idle");
            if (rowsArr == null) return slime(key, frame, flip, flash);
            b = rows(ck, rowsArr, mobPal(key), flip);
        }
        return flash ? white(ck + "|w", b) : b;
    }

    /** 그림에서 맨 위 칠해진 줄 (왕관 · 뿔 자리) */
    private final Map<String, Integer> topRows = new java.util.HashMap<>();

    private int mobTop(String arch, String frame) {
        String k = arch + "|" + frame;
        Integer v = topRows.get(k);
        if (v != null) return v;
        JSONObject a = arch(arch);
        JSONObject fr = a == null ? null : a.optJSONObject("frames");
        JSONArray rowsArr = fr == null ? null : fr.optJSONArray(frame);
        if (rowsArr == null && fr != null) rowsArr = fr.optJSONArray("idle");
        int i = 0;
        if (rowsArr != null) {
            while (i < rowsArr.length() - 1 && rowsArr.optString(i).replace(".", "").isEmpty()) i++;
        }
        topRows.put(k, i);
        return i;
    }

    private Bitmap horn(boolean flip) {
        JSONObject h = data().optJSONObject("horn");
        return rows("horn|" + (flip ? 1 : 0), h == null ? null : h.optJSONArray("rows"), h == null ? null : h.optJSONObject("palette"), flip);
    }

    private Bitmap chest(boolean open, boolean gold) {
        JSONObject ch = data().optJSONObject("chest");
        if (ch == null) return rows("chest-none", null, null, false);
        return rows("chest|" + open + "|" + gold, ch.optJSONArray(open ? "open" : "closed"), ch.optJSONObject(gold ? "gold" : "palette"), false);
    }

    private Bitmap item(String slot, String weaponType, String rarity) {
        JSONObject it = data().optJSONObject("items");
        if (it == null) return rows("item-none", null, null, false);
        String wt = "weapon".equals(slot) && weaponType != null && !weaponType.isEmpty() && !"sword".equals(weaponType) ? weaponType : "";
        JSONObject icons = it.optJSONObject("icons");
        JSONObject pals = it.optJSONObject("palettes");
        JSONArray rowsArr = icons == null ? null : icons.optJSONArray(wt.isEmpty() ? slot : wt);
        return rows("item|" + slot + "|" + wt + "|" + rarity, rowsArr, pals == null ? null : pals.optJSONObject(rarity), false);
    }

    private Bitmap gem(String key) {
        JSONObject g = data().optJSONObject("gems");
        if (g == null) return rows("gem-none", null, null, false);
        JSONObject pals = g.optJSONObject("palettes");
        return rows("gem|" + key, g.optJSONArray("rows"), pals == null ? null : pals.optJSONObject(key), false);
    }

    private Bitmap keeper(boolean walk, boolean flip) {
        JSONObject k = data().optJSONObject("keeper");
        if (k == null) return rows("keeper-none", null, null, false);
        return rows("keeper|" + walk + "|" + flip, k.optJSONArray(walk ? "walk" : "idle"), k.optJSONObject("palette"), flip);
    }

    /** crown · horn · soup · meat · tray */
    private Bitmap sprite(String name) {
        JSONObject d = data();
        switch (name) {
            case "crown":
            case "horn": {
                JSONObject o = d.optJSONObject(name);
                return rows(name, o == null ? null : o.optJSONArray("rows"), o == null ? null : o.optJSONObject("palette"), false);
            }
            default: {
                JSONObject food = d.optJSONObject("food");
                return rows(name, food == null ? null : food.optJSONArray(name), food == null ? null : food.optJSONObject(name + "Pal"), false);
            }
        }
    }

    /** 몬스터 몸통 (무지개는 보석 색이 돌아간다) */
    private Bitmap monster(String color, String frame, int tick) {
        if (!"rainbow".equals(color)) return PixelArt.slime(ctx, frame, color, 1, false);
        String gemKey = GEM_ORDER[(tick / 6) % GEM_ORDER.length];
        String key = "rainbow|" + frame + "|" + gemKey;
        Bitmap b = cached(key);
        if (b != null) return b;
        JSONObject slime = data().optJSONObject("slime");
        JSONObject gems = data().optJSONObject("gems");
        JSONObject gp = gems == null || gems.optJSONObject("palettes") == null ? null : gems.optJSONObject("palettes").optJSONObject(gemKey);
        JSONObject pal = new JSONObject();
        try {
            String ink = data().optString("ink", "#ff1a1423");
            pal.put("g", gp == null ? "#ffffd447" : gp.optString("c"));
            pal.put("G", gp == null ? "#ffc28a14" : gp.optString("C"));
            pal.put("l", gp == null ? "#fffff3a8" : gp.optString("l"));
            pal.put("w", "#ffffffff");
            pal.put("e", ink);
            pal.put("o", ink);
        } catch (Exception ignored) {
            // 기본 팔레트
        }
        JSONObject frames = slime == null ? null : slime.optJSONObject("frames");
        return rows(key, frames == null ? null : frames.optJSONArray(frame), pal, false);
    }

    /** 슬라임이 아닌 보스 그림 26×22 (boss-art.js) */
    private Bitmap bossArt(String art, String frame, boolean flash) {
        String key = "bossart|" + art + "|" + frame;
        JSONObject bosses = data().optJSONObject("bosses");
        JSONObject a = bosses == null || bosses.optJSONObject("art") == null ? null : bosses.optJSONObject("art").optJSONObject(art);
        JSONObject arch = a == null || bosses.optJSONObject("archs") == null ? null : bosses.optJSONObject("archs").optJSONObject(a.optString("arch"));
        if (arch == null) return boss("gold", true, false, frame, 0, flash);
        Bitmap b = rows(key, arch.optJSONArray(frame), a.optJSONObject("pal"), false);
        return flash ? white(key + "|w", b) : b;
    }

    /** 보스: 슬라임 + (뿔) + (왕관), 18×18 */
    private Bitmap boss(String color, boolean crown, boolean horns, String frame, int tick, boolean flash) {
        String key = "boss|" + color + "|" + crown + horns + "|" + frame + "|" + ("rainbow".equals(color) ? (tick / 6) % 6 : 0);
        Bitmap b = cached(key);
        if (b == null) {
            b = Bitmap.createBitmap(18, 18, Bitmap.Config.ARGB_8888);
            Canvas c = new Canvas(b);
            c.drawBitmap(monster(color, frame, tick), 0, 6, null);
            int topY = "squash".equals(frame) ? 10 : "stretch".equals(frame) ? 6 : 8;
            if (horns) {
                JSONObject h = data().optJSONObject("horn");
                JSONArray hr = h == null ? null : h.optJSONArray("rows");
                JSONObject hp = h == null ? null : h.optJSONObject("palette");
                c.drawBitmap(rows("horn|0", hr, hp, false), 3, topY - 3, null);
                c.drawBitmap(rows("horn|1", hr, hp, true), 11, topY - 3, null);
            }
            if (crown) c.drawBitmap(sprite("crown"), 5, topY - 4, null);
            keep(key, b);
        }
        return flash ? white(key + "|w", b) : b;
    }

    /** 3×5 도트 글꼴 (외곽선 포함) */
    private Bitmap textSprite(String text, int color, int scale) {
        String key = "t|" + text + "|" + color + "|" + scale;
        Bitmap b = cached(key);
        if (b != null) return b;
        JSONObject fontData = data().optJSONObject("font");
        String t = text.toUpperCase(Locale.ROOT);
        int gw = 3 * scale;
        int gap = scale;
        int w = Math.max(1, t.length() * (gw + gap) - gap + 2);
        int h = 5 * scale + 2;
        b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        Paint q = new Paint();
        int[][] outline = {{-1, 0}, {1, 0}, {0, -1}, {0, 1}, {-1, -1}, {1, 1}, {-1, 1}, {1, -1}};
        for (int pass = 0; pass < 2; pass++) {
            q.setColor(pass == 0 ? INK : color);
            int[][] offs = pass == 0 ? outline : new int[][]{{0, 0}};
            for (int[] o : offs) {
                for (int i = 0; i < t.length(); i++) {
                    JSONArray g = fontData == null ? null : fontData.optJSONArray(String.valueOf(t.charAt(i)));
                    if (g == null) continue;
                    for (int y = 0; y < 5; y++) {
                        String row = g.optString(y);
                        for (int x = 0; x < 3 && x < row.length(); x++) {
                            if (row.charAt(x) != '1') continue;
                            int px = 1 + i * (gw + gap) + x * scale + o[0];
                            int py = 1 + y * scale + o[1];
                            c.drawRect(px, py, px + scale, py + scale, q);
                        }
                    }
                }
            }
        }
        return keep(key, b);
    }

    static int mix(int a, int b, float t) {
        t = Math.max(0, Math.min(1, t));
        return Color.rgb(
                Math.round(Color.red(a) + (Color.red(b) - Color.red(a)) * t),
                Math.round(Color.green(a) + (Color.green(b) - Color.green(a)) * t),
                Math.round(Color.blue(a) + (Color.blue(b) - Color.blue(a)) * t));
    }
}
