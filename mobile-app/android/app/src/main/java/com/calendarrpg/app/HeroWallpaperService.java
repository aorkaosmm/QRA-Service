package com.calendarrpg.app;

import android.graphics.Canvas;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.service.wallpaper.WallpaperService;
import android.view.MotionEvent;
import android.view.SurfaceHolder;

/**
 * 라이브 배경화면: 하나뿐인 필드(Field)를 화면 전체 하늘 아래 땅 위에 그린다.
 * 앱 아래 필드화면 · 화면 위 용사 · 위젯과 같은 세계라 같은 슬라임 · 같은 장소 · 같은 체력이다.
 * 홈 화면이 보일 때만 그린다 (배터리 절약). 보이는 동안은 화면 위 용사가 숨는다 (필드화면은 하나).
 */
public class HeroWallpaperService extends WallpaperService {
    @Override
    public Engine onCreateEngine() {
        return new HeroEngine();
    }

    private class HeroEngine extends Engine {
        private final Handler handler = new Handler(Looper.getMainLooper());
        private final Runnable tick = this::frame;
        private Field field;
        private FieldRenderer renderer;
        private boolean visible;
        private boolean counted;

        @Override
        public void onCreate(SurfaceHolder holder) {
            super.onCreate(holder);
            setTouchEventsEnabled(true);
            field = Field.get(HeroWallpaperService.this);
            renderer = new FieldRenderer(HeroWallpaperService.this, FieldRenderer.WALLPAPER);
        }

        private void count(boolean on) {
            if (on == counted) return;
            counted = on;
            if (on) Field.wallpaperShowing.incrementAndGet();
            else Field.wallpaperShowing.decrementAndGet();
        }

        @Override
        public void onVisibilityChanged(boolean v) {
            visible = v;
            count(v);
            handler.removeCallbacks(tick);
            if (v) handler.post(tick);
        }

        @Override
        public void onSurfaceChanged(SurfaceHolder holder, int format, int width, int height) {
            super.onSurfaceChanged(holder, format, width, height);
            renderer.layout(0, 0, width, height, getResources().getDisplayMetrics().density);
            frame();
        }

        @Override
        public void onSurfaceDestroyed(SurfaceHolder holder) {
            visible = false;
            count(false);
            handler.removeCallbacks(tick);
            super.onSurfaceDestroyed(holder);
        }

        @Override
        public void onDestroy() {
            count(false);
            handler.removeCallbacks(tick);
            super.onDestroy();
        }

        @Override
        public void onTouchEvent(MotionEvent event) {
            if (event.getAction() == MotionEvent.ACTION_UP) {
                float[] w = renderer.toWorld(event.getX(), event.getY());
                field.tap(w[0], w[1]);
            }
            super.onTouchEvent(event);
        }

        private void frame() {
            long now = SystemClock.uptimeMillis();
            SurfaceHolder holder = getSurfaceHolder();
            Canvas c = null;
            try {
                c = holder.lockCanvas();
                if (c != null) {
                    field.advance(now);
                    renderer.draw(c, field);
                }
            } catch (IllegalStateException ignored) {
                // 화면이 사라지는 중
            } finally {
                if (c != null) {
                    try {
                        holder.unlockCanvasAndPost(c);
                    } catch (IllegalArgumentException | IllegalStateException ignored) {
                        // 무시
                    }
                }
            }
            if (visible) {
                // 홈 화면이 보이는 중 → 위젯도 1.8초마다 같은 장면으로
                WidgetFrames.tick(HeroWallpaperService.this, field, now, true);
                handler.postDelayed(tick, 33);
            }
        }
    }
}
