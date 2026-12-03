package com.calendarrpg.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.graphics.Bitmap;
import android.os.SystemClock;

/**
 * 홈 위젯(용사)이 보여 줄 장면: 하나뿐인 필드가 실제로 움직인 모습을 0.15초마다 한 장씩 찍어 두고(12장 = 1.8초),
 * 위젯 넘김 화면(ViewFlipper)에 넣는다. 홈 화면(라이브 배경화면이 보일 때)에서는 1.8초마다 새 장면으로 바꿔
 * 거의 실시간으로 따라가고, 그 밖에는 장면이 바뀔 때 · 앱을 나갈 때 · 1분마다 바꾼다.
 */
final class WidgetFrames {
    static final int COUNT = 12;
    static final long STEP_MS = 150;
    /** 위젯에 보이는 세계 창 (도트) */
    static final int CAM_W = 72;
    static final int CAM_H = 32;

    private static final Bitmap[] ring = new Bitmap[COUNT];
    private static int head;
    private static int filled;
    private static long lastCapture;
    private static long lastPush = -1;
    private static long sceneAt;
    private static String scene = "";
    private static int[] ids = new int[0];
    private static long idsAt = -1;
    private static FieldRenderer renderer;

    private WidgetFrames() {}

    /** 위젯 칸 높이 60dp 에 맞는 정수 배율 */
    static int scale(Context c) {
        float d = c.getResources().getDisplayMetrics().density;
        return Math.max(2, (int) Math.floor(60 * d / CAM_H));
    }

    static synchronized boolean hasWidgets(Context c, long now) {
        if (idsAt < 0 || now - idsAt > 10000 || now < idsAt) {
            idsAt = now;
            try {
                ids = AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, HeroWidgetProvider.class));
            } catch (RuntimeException e) {
                ids = new int[0];
            }
        }
        return ids != null && ids.length > 0;
    }

    /** 위젯을 새로 놓았거나 치웠을 때 */
    static synchronized void forgetWidgets() {
        idsAt = -1;
    }

    /**
     * 필드를 보여 주는 화면이 한 장 그린 뒤 부른다.
     * stream = 홈 화면이 보이는 중 (라이브 배경화면) → 1.8초마다 위젯을 새 장면으로
     */
    static synchronized void tick(Context c, Field f, long now, boolean stream) {
        if (!hasWidgets(c, now)) return;
        if (now - lastCapture >= STEP_MS || now < lastCapture) {
            lastCapture = now;
            capture(c, f);
        }
        String sig = f.sceneSig();
        if (!sig.equals(scene)) {
            scene = sig;
            sceneAt = now;
        }
        long loop = COUNT * STEP_MS;
        boolean due;
        if (lastPush < 0) due = true;
        else if (stream) due = now - lastPush >= loop;
        else due = (sceneAt > lastPush && now - sceneAt >= loop) || now - lastPush >= 60000;
        if (due && filled >= COUNT) {
            lastPush = now;
            WidgetUpdater.updateHeroes(c);
        }
    }

    /** 앱을 나갈 때: 방금까지의 장면으로 바로 바꾼다 */
    static synchronized void flush(Context c) {
        long now = SystemClock.uptimeMillis();
        if (filled == 0 || !hasWidgets(c, now)) return;
        lastPush = now;
        WidgetUpdater.updateHeroes(c);
    }

    private static void capture(Context c, Field f) {
        if (renderer == null) {
            renderer = new FieldRenderer(c, FieldRenderer.WIDGET);
            renderer.camW = CAM_W;
            renderer.camH = CAM_H;
        }
        renderer.density = c.getResources().getDisplayMetrics().density;
        int s = scale(c);
        Bitmap b = ring[head];
        if (b == null || b.getWidth() != CAM_W * s || b.getHeight() != CAM_H * s) {
            b = Bitmap.createBitmap(CAM_W * s, CAM_H * s, Bitmap.Config.ARGB_8888);
            ring[head] = b;
        }
        renderer.widgetFrame(f, b);
        head = (head + 1) % COUNT;
        filled = Math.min(COUNT, filled + 1);
    }

    /** 위젯에 넣을 12장 (오래된 장면부터). 아직 찍은 게 없으면 지금 장면으로 채운다 */
    static synchronized Bitmap[] frames(Context c) {
        if (filled == 0) capture(c, Field.get(c));
        Bitmap[] out = new Bitmap[COUNT];
        for (int i = 0; i < COUNT; i++) {
            int idx = filled < COUNT ? Math.min(i, filled - 1) : (head + i) % COUNT;
            out[i] = ring[idx];
        }
        return out;
    }

    /** 테스트용 */
    static synchronized void reset() {
        for (int i = 0; i < COUNT; i++) ring[i] = null;
        head = 0;
        filled = 0;
        lastCapture = 0;
        lastPush = -1;
        scene = "";
        idsAt = -1;
        renderer = null;
    }
}
