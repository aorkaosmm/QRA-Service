package com.calendarrpg.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.app.Application;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.graphics.drawable.BitmapDrawable;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.TextView;

import androidx.test.core.app.ApplicationProvider;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.android.controller.ServiceController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowAppWidgetManager;
import org.robolectric.shadows.ShadowPendingIntent;
import org.robolectric.shadows.ShadowSettings;
import org.robolectric.shadows.ShadowSystemClock;
import org.robolectric.shadows.ShadowWindowManagerImpl;

import java.io.File;
import java.io.FileOutputStream;
import java.time.Duration;
import java.util.Locale;

/** 하나뿐인 필드(앱 필드화면 · 라이브 배경화면 · 화면 위 용사 · 위젯)와 위젯 네이티브 코드 점검 (Robolectric 실제 그래픽 모드) */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class NativeTest {
    private Context ctx;
    private long up = 1_000_000L;
    private static final String SNAP = "{\"v\":1,\"today\":\"2026-11-27\",\"dateLabel\":\"11월 27일 (금)\",\"done\":1,\"total\":5,"
            + "\"items\":[{\"k\":\"daily\",\"id\":\"d1\",\"day\":\"2026-11-27\",\"title\":\"점심 식사\",\"time\":\"12:30\",\"done\":false},"
            + "{\"k\":\"task\",\"id\":\"t1\",\"day\":\"2026-11-27\",\"title\":\"분기 보고서 제출\",\"time\":\"\",\"done\":false},"
            + "{\"k\":\"daily\",\"id\":\"d2\",\"day\":\"2026-11-27\",\"title\":\"공부 1시간\",\"time\":\"\",\"done\":true}],"
            + "\"hero\":{\"name\":\"용사\",\"level\":7,\"xp\":120,\"xpNext\":300,\"hp\":80,\"maxHp\":140,\"gold\":512,\"slimes\":42},"
            + "\"gear\":{\"weapon\":\"legendary\",\"helmet\":\"rare\",\"armor\":\"epic\",\"cape\":\"legendary\"}}";
    private static final String SETUP = "{\"maxHp\":140,\"atk\":14,\"def\":4,\"level\":7,\"crit\":0.1,\"critMult\":1.8,"
            + "\"name\":\"용사\",\"chatter\":\"오늘 임무 3개 남았어요!\",\"coinsLeft\":60,"
            + "\"gear\":{\"weapon\":\"legendary\",\"helmet\":\"rare\",\"armor\":\"epic\",\"cape\":\"legendary\",\"weaponType\":\"sword\"},"
            + "\"spawn\":{\"min\":1,\"max\":2,\"alive\":2}}";

    @Before
    public void setUp() throws Exception {
        ctx = ApplicationProvider.getApplicationContext();
        Store.prefs(ctx).edit().clear().commit();
        Store.saveSnapshot(ctx, new JSONObject(SNAP));
        Field.reset();
        Field.wallOffset = 0;
        Field.appShowing = false;
        Field.wallpaperShowing.set(0);
        WidgetFrames.reset();
    }

    @After
    public void tearDown() {
        Field.reset();
        Field.wallOffset = 0;
        Field.appShowing = false;
        Field.wallpaperShowing.set(0);
    }

    private static void save(Bitmap b, String name) throws Exception {
        File f = new File(System.getProperty("user.dir"), "build/test-out/" + name);
        f.getParentFile().mkdirs();
        try (FileOutputStream out = new FileOutputStream(f)) {
            b.compress(Bitmap.CompressFormat.PNG, 100, out);
        }
    }

    private Field field() throws Exception {
        Field f = Field.get(ctx);
        f.setup(new JSONObject(SETUP));
        f.advance(up);
        return f;
    }

    /** 화면이 보이는 것처럼 필드 시간을 1/30초씩 흘린다 (실제 시각도 같이) */
    private void run(Field f, long ms) {
        for (long t = 0; t < ms; t += 33) {
            up += 33;
            Field.wallOffset += 33;
            f.advance(up);
        }
    }

    /** cond 가 될 때까지 (최대 ms) */
    private boolean runUntil(Field f, long ms, java.util.function.BooleanSupplier cond) {
        for (long t = 0; t < ms; t += 33) {
            if (cond.getAsBoolean()) return true;
            run(f, 33);
        }
        return cond.getAsBoolean();
    }

    private Bitmap render(Field f, int style, int w, int h) {
        FieldRenderer r = new FieldRenderer(ctx, style);
        r.layout(0, 0, w, h, 2.625f);
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        r.draw(new Canvas(b), f);
        return b;
    }

    private static int painted(Bitmap b, int y0, int y1) {
        int n = 0;
        for (int y = y0; y < y1; y += 2) for (int x = 0; x < b.getWidth(); x += 2) if (Color.alpha(b.getPixel(x, y)) > 0) n++;
        return n;
    }

    private JSONObject raid(long startAt, int hp, int perSec) throws Exception {
        JSONObject a = new JSONObject();
        a.put("kind", "raid");
        a.put("key", "raid:" + startAt);
        a.put("name", "레이드 1단계");
        a.put("gate", "fort");
        a.put("theme", new JSONObject().put("sky", new JSONArray().put("#0f2418").put("#24553a")).put("ground", "#3f7a43").put("accent", "#ff9f43"));
        a.put("boss", new JSONObject().put("name", "끈적끈적 왕슬라임").put("color", "green").put("crown", true).put("horns", false)
                .put("skills", new JSONArray()
                        .put(new JSONObject().put("name", "점액 폭탄").put("fx", "orb").put("color", "#6fdc8c").put("n", 3))
                        .put(new JSONObject().put("name", "끈적 늪").put("fx", "pool").put("color", "#3fae5a"))));
        a.put("hp", hp);
        a.put("T", 60);
        a.put("fromSec", 0);
        a.put("startAt", startAt);
        a.put("arriveAt", startAt);
        JSONArray per = new JSONArray();
        JSONArray top = new JSONArray();
        for (int i = 0; i < 60; i++) {
            per.put(perSec);
            top.put(new JSONArray().put(perSec / 2).put(perSec / 4));
        }
        a.put("perSec", per);
        a.put("top2", top);
        a.put("allies", new JSONArray()
                .put(new JSONObject().put("weapon", "epic").put("armor", "rare").put("weaponType", "bow"))
                .put(new JSONObject().put("weapon", "rare").put("helmet", "epic").put("weaponType", "staff")));
        return a;
    }

    // ── 도트 그림 ───────────────────────────────

    @Test
    public void heroUsesGearColors() throws Exception {
        JSONObject gear = new JSONObject(SNAP).getJSONObject("gear");
        Bitmap b = PixelArt.hero(ctx, "idle0", gear, 8, false);
        assertEquals(32 * 8, b.getWidth());
        assertEquals(24 * 8, b.getHeight());
        save(b, "hero-legendary.png");
        Bitmap plain = PixelArt.hero(ctx, "idle0", new JSONObject("{\"weapon\":\"common\"}"), 8, false);
        assertTrue(!b.sameAs(plain));
        assertNotEquals(Color.TRANSPARENT, b.getPixel((8 + 7) * 8 + 4, (8 + 3) * 8 + 4));
        Bitmap blink = PixelArt.hero(ctx, "blink", gear, 8, false);
        assertTrue("눈 감은 자세도 그려져야 함", painted(blink, 0, blink.getHeight()) > 100);
    }

    @Test
    public void heroHoldsJobWeapon() throws Exception {
        JSONObject sword = new JSONObject("{\"weapon\":\"rare\",\"weaponType\":\"sword\"}");
        JSONObject bow = new JSONObject("{\"weapon\":\"rare\",\"weaponType\":\"bow\"}");
        JSONObject staff = new JSONObject("{\"weapon\":\"rare\",\"weaponType\":\"staff\"}");
        JSONObject old = new JSONObject("{\"weapon\":\"rare\"}");
        Bitmap s = PixelArt.hero(ctx, "atk1", sword, 6, false);
        Bitmap b = PixelArt.hero(ctx, "atk1", bow, 6, false);
        Bitmap st = PixelArt.hero(ctx, "atk1", staff, 6, false);
        assertFalse("궁수는 활", s.sameAs(b));
        assertFalse("마법사는 지팡이", s.sameAs(st));
        assertTrue("예전 요약(무기 종류 없음)은 검", s.sameAs(PixelArt.hero(ctx, "atk1", old, 6, false)));
    }

    // ── 하나뿐인 필드 ───────────────────────────────

    @Test
    public void oneFieldLooksTheSameOnEverySurface() throws Exception {
        Field f = field();
        run(f, 7000);
        assertTrue("슬라임이 나와 있어야 함", f.slimes.size() > 0);
        assertTrue("싱글턴: 어디서 불러도 같은 필드", f == Field.get(ctx));
        // 앱 필드화면(412dp 폭 × 112dp, 2.625배) · 라이브 배경화면(1080×2400) · 화면 위 용사(140dp 띠)
        Bitmap strip = render(f, FieldRenderer.STRIP, 1080, 294);
        Bitmap wall = render(f, FieldRenderer.WALLPAPER, 1080, 2400);
        Bitmap over = render(f, FieldRenderer.OVERLAY, 1080, 385);
        save(strip, "field-strip.png");
        save(wall, "field-wallpaper.png");
        save(over, "field-overlay.png");
        int band = Field.H * 5;  // 세계 높이 56도트 × 5배
        int wallTop = Math.round(2400 * 0.8f / 5) * 5 - band;
        int diff = 0;
        for (int y = 0; y < band; y++) {
            for (int x = 0; x < 1080; x++) if (strip.getPixel(x, 294 - band + y) != wall.getPixel(x, wallTop + y)) diff++;
        }
        assertEquals("앱 필드화면과 배경화면의 세계 띠는 픽셀까지 같아야 함", 0, diff);
        // 화면 위 용사는 배경만 없고 용사 · 슬라임은 같은 자리 같은 색
        int same = 0;
        int opaque = 0;
        for (int y = 0; y < band; y++) {
            for (int x = 0; x < 1080; x++) {
                int c = over.getPixel(x, 385 - band + y);
                if (Color.alpha(c) != 255) continue;
                opaque++;
                if (c == wall.getPixel(x, wallTop + y)) same++;
            }
        }
        assertTrue("화면 위 용사에 용사 · 슬라임이 그려져야 함", opaque > 2000);
        assertEquals("불투명한 픽셀은 배경화면과 같아야 함", opaque, same);
        assertEquals("화면 위 용사 배경은 투명", 0, Color.alpha(over.getPixel(2, 2)));
    }

    @Test
    public void heroFaintsRestsAtInnEatsAndDashesBack() throws Exception {
        Field f = field();
        run(f, 1000);
        Field.Slime s = new Field.Slime();
        s.atk = 9999;
        s.x = f.hero.x + 4;
        s.face = -1;
        s.kind = "normal";
        s.color = "red";
        f.hitHero(s);
        assertEquals("faint", f.hero.state);
        assertTrue(f.status().getBoolean("fainted"));
        assertTrue(runUntil(f, 6000, () -> "inn".equals(f.scene)));
        assertEquals("room", f.room);
        assertTrue("붕대를 감는다", f.bandage);
        run(f, 1500);
        assertEquals("침대에서 잠", "sleep", f.hero.state);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-inn-room.png");
        assertTrue(f.describe().startsWith("여관에서 회복 중"));
        assertTrue(f.status().getBoolean("inn"));
        // 체력이 거의 찼다고 치고 빨리 감기 → 1층 식당에서 밥
        assertTrue(runUntil(f, 8000, () -> "rest".equals(f.seq != null ? f.seq.phase : "")));
        f.hero.hp = f.maxHp - 1;
        assertTrue(runUntil(f, 20000, () -> f.food != null && "eat".equals(f.seq != null ? f.seq.phase : "")));
        assertEquals("hall", f.room);
        run(f, 1200);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-inn-hall.png");
        assertEquals("여관 식당에서 밥 먹는 중", f.describe());
        assertTrue(runUntil(f, 15000, () -> "field".equals(f.scene)));
        assertFalse("다 나으면 붕대를 푼다", f.bandage);
        assertEquals(f.maxHp, Math.round(f.hero.hp));
        JSONObject took = f.take();
        assertEquals(1, took.getJSONObject("report").getInt("faints"));
        assertEquals("가져가면 기록은 비워짐", 0, f.take().getJSONObject("report").getInt("faints"));
    }

    @Test
    public void raidWalksToFortFightsBossAndReturns() throws Exception {
        Field f = field();
        run(f, 1500);
        long startAt = Field.wall() + 4000;
        f.setActivity(raid(startAt, 3000, 60));
        assertEquals("레이드로 걸어간다", "travel", f.scene);
        assertEquals("레이드 1단계로 가는 중", f.describe());
        run(f, 1000);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-travel.png");
        assertTrue(runUntil(f, 4000, () -> "dungeon".equals(f.scene)));
        assertTrue(f.place.boss);
        assertEquals("파티원도 함께", 2, f.allies.size());
        // 무대는 오른쪽 끝에 붙고, 용사는 첫 공격 전에 무대 왼쪽에서 들어온다
        assertEquals("오른쪽 끝", Field.W - 2, f.panel.x1(), 0.5);
        assertEquals(Field.dockRect(50).x0, f.panel.x0, 0.5);
        long early = startAt - Field.wall();
        assertTrue("첫 공격 " + early + "ms 전에 도착", early > 1500 && early <= (long) (Field.approachSec() * 1000) + 40);
        assertTrue("무대 왼쪽에서 시작", f.hero.x < f.place.spot - 100);
        for (Field.Ally a : f.allies) assertTrue("파티원도 왼쪽에서", a.x < f.place.spot - 60);
        // 0초(첫 공격)에는 보스 앞에 딱 와 있다 — 앱 던전 탭의 '이동'이 끝나는 때
        assertTrue(runUntil(f, 3000, () -> Field.wall() >= startAt));
        assertEquals("0초에 보스 앞", f.place.spot, f.hero.x, 1.5);
        assertTrue("보스 앞 자리", f.place.spot > f.panel.x0 + f.panel.w * 0.6f);
        run(f, 1200);
        for (Field.Ally a : f.allies) assertEquals("파티원도 자리에", a.tx, a.x, 1.0);
        run(f, 4800);
        float before = f.place.left;
        assertTrue("시간이 지나면 보스 체력이 준다", before < 3000);
        assertTrue(f.describe().startsWith("끈적끈적 왕슬라임 전투 중"));
        // 필드화면에서 보스를 누르면 "boss" → 앱이 공격으로 센다
        assertEquals("boss", f.tap(f.place.bossX, 10));
        f.event(new JSONObject().put("type", "bossExtra").put("key", "raid:" + startAt).put("extra", 500));
        run(f, 100);
        assertTrue("앱에서 때린 피해도 반영", f.place.left < before - 400);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-boss.png");
        save(render(f, FieldRenderer.WALLPAPER, 1080, 2400), "field-boss-wallpaper.png");
        assertTrue(runUntil(f, 60000, () -> f.place != null && f.place.dead));
        f.event(new JSONObject().put("type", "result").put("kind", "raid").put("win", true));
        f.setActivity(null);
        assertTrue(runUntil(f, 3000, () -> f.seq != null && "return".equals(f.seq.kind)));
        assertTrue(runUntil(f, 8000, () -> "field".equals(f.scene)));
        assertTrue("사냥터로 달려 돌아온다 (구름먼지)", f.seq == null || "dash".equals(f.seq.kind));
    }

    @Test
    public void bossAttacksAndUsesTwoSkillsOnSchedule() throws Exception {
        Field f = field();
        run(f, 500);
        long startAt = Field.wall() + 3000;
        f.setActivity(raid(startAt, 10_000_000, 10));
        assertTrue(runUntil(f, 4000, () -> "dungeon".equals(f.scene)));
        assertTrue(runUntil(f, 7000, () -> Field.wall() >= startAt + 3100));
        assertNotNull("3초: 보스 공격", f.place.move);
        assertTrue(!f.place.move.skill);
        Field.Pose pose = f.bossPose(f.place, (Field.wall() - startAt) / 1000f, new Field.Pose());
        assertEquals("공격 전에 움츠린다", "squash", pose.frame);
        float hp = f.hero.hp;
        run(f, 500);
        assertTrue("공격이 닿으면 용사 체력이 조금", f.hero.hp < hp);
        assertTrue(runUntil(f, 4000, () -> Field.wall() >= startAt + 7100));
        assertTrue("7초: 첫째 스킬", f.place.move != null && f.place.move.skill);
        assertEquals("점액 폭탄", f.place.move.def.name);
        boolean named = false;
        for (Field.Lbl l : f.labels) named |= "「점액 폭탄」".equals(l.text);
        assertTrue("스킬 이름이 뜬다", named);
        run(f, 800);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-boss-skill.png");
        // 체력이 낮으면 막아 낸다 (최대의 30% 아래로는 안 내려감)
        f.hero.hp = f.maxHp * 0.31f;
        assertTrue(runUntil(f, 4000, () -> Field.wall() >= startAt + 11_600));
        assertTrue("막기", f.hero.hp >= f.maxHp * Field.HP_FLOOR);
        boolean guard = false;
        for (Field.Txt t : f.texts) guard |= "GUARD".equals(t.text);
        assertTrue("GUARD 표시", guard);
        assertTrue(runUntil(f, 9000, () -> Field.wall() >= startAt + 19_100));
        assertEquals("19초: 둘째 스킬", "끈적 늪", f.place.move.def.name);
        run(f, 600);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-boss-skill2.png");
        // 이미 싸우는 중에 열면 보스 앞에서 바로 (용사도 파티원도)
        Field.reset();
        Field g = field();
        long started = Field.wall() - 20_000;
        g.setActivity(raid(started, 10_000_000, 10));
        assertEquals("dungeon", g.scene);
        assertEquals(g.place.spot, g.hero.x, 0.5);
        for (Field.Ally a : g.allies) assertEquals(a.tx, a.x, 0.5);
    }

    @Test
    public void dayDungeonHuntsForGemsAndEndsByItself() throws Exception {
        Field f = field();
        run(f, 500);
        long now = Field.wall();
        JSONObject a = new JSONObject();
        a.put("kind", "day").put("key", "day:" + now).put("name", "불꽃 동굴").put("gate", "cave");
        a.put("theme", new JSONObject().put("sky", new JSONArray().put("#2a0f14").put("#6b1d22")).put("ground", "#8a3a2a").put("accent", "#ff4d6d"));
        a.put("monster", "red").put("gems", new JSONArray().put("ruby"));
        a.put("arriveAt", now + 4000).put("startAt", now + 4000).put("endsAt", now + 40000);
        // 보석은 정산과 같은 때에만 나온다 (앱이 dungeonDrops 로 계산해서 넘김)
        a.put("drops", new JSONArray().put(new JSONArray().put(now + 9000).put("ruby")).put(new JSONArray().put(now + 15000).put("ruby")));
        f.setActivity(a);
        assertTrue(runUntil(f, 6000, () -> "dungeon".equals(f.scene)));
        assertEquals("오른쪽 끝", Field.W - 2, f.panel.x1(), 0.5);
        assertTrue(runUntil(f, 6000, () -> Field.wall() >= now + 8900));
        assertTrue("정해진 때 전에는 보석이 안 나옴", f.gemFx.isEmpty());
        assertTrue(runUntil(f, 400, () -> !f.gemFx.isEmpty()));
        assertEquals("ruby", f.gemFx.get(0).key);
        boolean plus = false;
        for (Field.Txt t : f.texts) plus |= "+1".equals(t.text);
        assertTrue("+1 표시", plus);
        for (Field.Slime s : f.slimes) assertEquals("요일 던전 몬스터", "red", s.color);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-day-dungeon.png");
        assertEquals("불꽃 동굴에서 보석 사냥 중", f.describe());
        // 던전에서 잡은 슬라임 수는 앱(던전 탭 기록)으로
        assertTrue(runUntil(f, 20000, () -> f.rDgKills > 0));
        int dg = f.rDgKills;
        JSONObject rep = f.take().getJSONObject("report");
        assertEquals(dg, rep.getInt("dgKills"));
        assertTrue("던전 처치도 슬라임 처치", rep.getInt("kills") >= dg);
        assertEquals(0, f.rDgKills);
        // 앱을 안 열어도 시간이 다 되면 스스로 사냥터로
        assertTrue(runUntil(f, 50000, () -> "field".equals(f.scene)));
    }

    @Test
    public void innContinuesAfterAppRestart() throws Exception {
        Field f = field();
        f.startInn();
        assertTrue(runUntil(f, 3000, () -> "inn".equals(f.scene)));
        f.hero.hp = 20;
        f.save();
        Field.reset();
        Field.wallOffset += 10_000;  // 10초 뒤 다시 켬
        Field g = Field.get(ctx);
        assertTrue("다른 필드 객체", g != f);
        assertEquals("여관에서 이어서", "inn", g.scene);
        assertTrue("쉬는 동안 회복 (4%/초 × 10초)", g.hero.hp >= 20 + 140 * 0.04f * 9);
        assertEquals("장비도 그대로", "legendary", g.gear.optString("weapon"));
    }

    private String resource(String name) throws Exception {
        try (java.io.InputStream in = getClass().getClassLoader().getResourceAsStream(name)) {
            return new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        }
    }

    /** 앱(field-sync.js)이 실제로 만드는 레이드 JSON 을 필드가 그대로 알아듣는지 */
    @Test
    public void fieldUnderstandsWhatTheAppSends() throws Exception {
        JSONObject fx = new JSONObject(resource("raid-from-app.json"));
        Field f = Field.get(ctx);
        f.rCoins = 3;
        f.setup(fx.getJSONObject("setup"));
        assertEquals("앱이 아직 받아 가지 않은 동전만큼 덜 남음", 57, f.coinsLeft);
        f.advance(up);
        JSONObject a = fx.getJSONObject("activity");
        long start = Field.wall() + 4000;
        a.put("startAt", start).put("arriveAt", start);
        f.setActivity(a);
        assertEquals("travel", f.scene);
        assertTrue(runUntil(f, 6000, () -> "dungeon".equals(f.scene)));
        assertEquals(60, f.place.perSec.length);
        assertEquals(60, f.place.top2.length);
        assertEquals(60, f.place.topMine.length);
        assertEquals("파티원 둘", 2, f.allies.size());
        assertEquals("staff", f.allies.get(0).gear.optString("weaponType"));
        assertEquals("보스 고유 스킬 둘", 2, f.place.skills.length);
        assertEquals("점액 폭탄", f.place.skills[0].name);
        assertEquals("orb", f.place.skills[0].fx);
        assertEquals(3, f.place.skills[0].n);
        assertEquals(0xff6fdc8c, f.place.skills[0].color);
        assertEquals("pool", f.place.skills[1].fx);
        JSONArray moves = fx.getJSONArray("moves");
        for (int sec = 0; sec < moves.length(); sec++) assertEquals("보스 동작 시간표 " + sec + "초 (boss-moves.js 와 같음)", moves.getInt(sec), Field.moveAt(sec));
        run(f, 2_500);
        float t = (Field.wall() - start) / 1000f;
        int k = (int) Math.floor(t);
        double done = 0;
        for (int i = 0; i < k; i++) done += f.place.perSec[i];
        done += f.place.perSec[k] * (t - k);
        assertEquals("보스 체력 = 체력 - 초당 피해 합 (앱의 던전 탭과 같은 계산)", f.place.hp - done, f.place.left, 2.0);
        f.event(new JSONObject().put("type", "bossExtra").put("key", a.getString("key")).put("extra", 1000));
        run(f, 33);
        assertTrue("던전 탭의 터치 · 필살기 피해", f.place.left < f.place.hp - done - 990);
    }

    @Test
    public void tapsReachSlimesAndHero() throws Exception {
        Field f = field();
        assertTrue(runUntil(f, 15000, () -> {
            for (Field.Slime s : f.slimes) if (s.entered && !s.dead) return true;
            return false;
        }));
        Field.Slime target = null;
        for (Field.Slime s : f.slimes) if (s.entered && !s.dead) target = s;
        float hp = target.hp;
        assertEquals("slime", f.tap(target.x, target.y + 4));
        assertTrue(target.hp < hp || target.dead);
        f.slimes.clear();
        assertEquals("hero", f.tap(f.hero.x, f.hero.y + 8));
        assertEquals("", f.tap(-50, 50));
    }

    // ── 위젯 ───────────────────────────────

    @Test
    public void heroWidgetShowsTheSameFieldMoving() throws Exception {
        Field f = field();
        ShadowAppWidgetManager sm = Shadows.shadowOf(AppWidgetManager.getInstance(ctx));
        int id = sm.createWidget(HeroWidgetProvider.class, R.layout.widget_hero);
        WidgetFrames.forgetWidgets();
        // 홈 화면(배경화면)이 보이는 동안: 0.15초마다 찍고 1.8초마다 위젯을 새 장면으로
        for (int i = 0; i < 160; i++) {
            run(f, 33);
            WidgetFrames.tick(ctx, f, up, true);
        }
        View v = sm.getViewFor(id);
        assertEquals("용사  Lv.7", ((TextView) v.findViewById(R.id.wh_name)).getText().toString());
        assertEquals(f.describe(), ((TextView) v.findViewById(R.id.wh_gold)).getText().toString());
        Bitmap first = ((BitmapDrawable) ((ImageView) v.findViewById(R.id.wh_f0)).getDrawable()).getBitmap();
        assertEquals(WidgetFrames.CAM_W * WidgetFrames.scale(ctx), first.getWidth());
        int changes = 0;
        Bitmap prev = first;
        for (int i = 1; i < 12; i++) {
            Bitmap fr = ((BitmapDrawable) ((ImageView) v.findViewById(HeroWidgetProvider.FRAME_IDS[i])).getDrawable()).getBitmap();
            if (!fr.sameAs(prev)) changes++;
            prev = fr;
        }
        assertTrue("12장이 실제로 움직인 장면 (바뀐 장 " + changes + ")", changes >= 2);
        int w = first.getWidth();
        int h = first.getHeight();
        Bitmap sheet = Bitmap.createBitmap(w * 6, h * 2, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(sheet);
        cv.drawColor(Color.parseColor("#191626"));
        for (int i = 0; i < 12; i++) {
            Bitmap fr = ((BitmapDrawable) ((ImageView) v.findViewById(HeroWidgetProvider.FRAME_IDS[i])).getDrawable()).getBitmap();
            cv.drawBitmap(fr, (i % 6) * w, (i / 6) * h, null);
        }
        save(sheet, "widget-field-frames.png");
    }

    @Test
    public void widgetCheckQueuesPendingAndFlipsItem() throws Exception {
        Intent i = new Intent(ctx, WidgetActionReceiver.class).setAction(WidgetActionReceiver.ACTION_TOGGLE)
                .putExtra("k", "daily").putExtra("id", "d1").putExtra("day", "2026-11-27");
        new WidgetActionReceiver().onReceive(ctx, i);
        JSONObject snap = Store.snapshot(ctx);
        assertTrue(snap.getJSONArray("items").getJSONObject(0).getBoolean("done"));
        assertEquals(2, snap.getInt("done"));
        JSONArray pending = Store.pending(ctx);
        assertEquals(1, pending.length());
        assertTrue(pending.getJSONObject(0).getBoolean("done"));
        new WidgetActionReceiver().onReceive(ctx, i);
        assertEquals(1, Store.pending(ctx).length());
        assertTrue(!Store.pending(ctx).getJSONObject(0).getBoolean("done"));
        assertEquals(1, Store.snapshot(ctx).getInt("done"));
    }

    @Test
    public void questWidgetInflatesWithItems() {
        FrameLayout parent = new FrameLayout(ctx);
        View v = QuestWidgetProvider.build(ctx, 7).apply(ctx, parent);
        assertEquals("점심 식사", ((TextView) v.findViewById(R.id.wq_title0)).getText().toString());
        assertEquals("11월 27일 (금)", ((TextView) v.findViewById(R.id.wq_date)).getText().toString());
        assertEquals("1 / 5", ((TextView) v.findViewById(R.id.wq_progress)).getText().toString());
        assertEquals(View.GONE, v.findViewById(R.id.wq_row3).getVisibility());
    }

    @Test
    public void widgetsWorkBeforeFirstAppLaunch() {
        Store.prefs(ctx).edit().clear().commit();
        Field.reset();
        FrameLayout parent = new FrameLayout(ctx);
        View v = QuestWidgetProvider.build(ctx, 1).apply(ctx, parent);
        assertEquals(View.VISIBLE, v.findViewById(R.id.wq_empty).getVisibility());
        View h = HeroWidgetProvider.build(ctx, 1).apply(ctx, parent);
        assertEquals("앱을 열어 모험을 시작하세요", ((TextView) h.findViewById(R.id.wh_gold)).getText().toString());
    }

    @Test
    public void oldVersionSnapshotStillDressesTheHero() {
        // 예전 버전(필드 정보 없음)에서 올라와도 위젯 요약의 장비 · 레벨로 용사를 그린다
        Field f = Field.get(ctx);
        assertEquals("legendary", f.gear.optString("weapon"));
        assertEquals(140, f.maxHp);
        assertEquals(7, f.level);
    }

    // ── 화면 위 용사 ───────────────────────────────

    private static ServiceController<HeroOverlayService> startOverlay() {
        ShadowSettings.setCanDrawOverlays(true);
        return Robolectric.buildService(HeroOverlayService.class).create().startCommand(0, 1);
    }

    private static void idle(long ms) {
        Shadows.shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(ms));
    }

    private static void layOut(View v, WindowManager.LayoutParams lp) {
        if (v.getWidth() > 0) return;
        int w = v.getResources().getDisplayMetrics().widthPixels;
        v.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(lp.height, View.MeasureSpec.EXACTLY));
        v.layout(0, 0, w, lp.height);
    }

    private static Bitmap frame(View v) {
        Bitmap b = Bitmap.createBitmap(v.getWidth(), v.getHeight(), Bitmap.Config.ARGB_8888);
        v.draw(new Canvas(b));
        return b;
    }

    @Test
    public void overlayServiceRunsWithPermission() {
        ServiceController<HeroOverlayService> sc = startOverlay();
        assertTrue(HeroOverlayService.isRunning());
        assertNotNull(Shadows.shadowOf(sc.get()).getLastForegroundNotification());
        assertTrue("같은 필드를 그린다", sc.get().view.field == Field.get(ctx));
        sc.destroy();
        assertFalse(HeroOverlayService.isRunning());
    }

    @Test
    public void overlayServiceRefusesWithoutPermission() {
        ShadowSettings.setCanDrawOverlays(false);
        ServiceController<HeroOverlayService> sc = Robolectric.buildService(HeroOverlayService.class).create().startCommand(0, 1);
        assertFalse(HeroOverlayService.isRunning());
        sc.destroy();
    }

    @Test
    @Config(qualifiers = "w360dp-h800dp-xxhdpi")
    public void overlayWindowFloatsAboveOtherAppsAndLetsTouchesThrough() {
        ServiceController<HeroOverlayService> sc = startOverlay();
        HeroOverlayService svc = sc.get();
        WindowManager.LayoutParams lp = svc.params;
        assertNotNull(lp);
        assertEquals(WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, lp.type);
        assertTrue((lp.flags & WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE) != 0);
        assertTrue((lp.flags & WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE) != 0);
        assertTrue(lp.alpha <= 0.8f);
        assertEquals(PixelFormat.TRANSLUCENT, lp.format);
        assertEquals(Gravity.BOTTOM, lp.gravity & Gravity.VERTICAL_GRAVITY_MASK);
        assertEquals(ViewGroup.LayoutParams.MATCH_PARENT, lp.width);
        assertEquals(420, lp.height);
        int nav = ctx.getResources().getIdentifier("navigation_bar_height", "dimen", "android");
        assertEquals(ctx.getResources().getDimensionPixelSize(nav), lp.y);
        View v = svc.view;
        ShadowWindowManagerImpl wm = Shadow.extract(svc.getSystemService(Context.WINDOW_SERVICE));
        assertTrue(wm.getViews().contains(v));
        sc.destroy();
        assertFalse(wm.getViews().contains(v));
    }

    @Test
    public void overlayMovesTheFieldAndRestsWhenScreenOff() {
        ServiceController<HeroOverlayService> sc = startOverlay();
        HeroOverlayService svc = sc.get();
        idle(100);
        HeroOverlayService.OverlayView v = svc.view;
        layOut(v, svc.params);
        frame(v);
        float t0 = Field.get(ctx).time;
        for (int i = 0; i < 30; i++) {
            ShadowSystemClock.advanceBy(Duration.ofMillis(50));
            frame(v);
        }
        assertTrue("화면 위 용사가 필드 시간을 흘린다", Field.get(ctx).time > t0 + 1f);
        assertTrue(v.isAnimating());
        ctx.sendBroadcast(new Intent(Intent.ACTION_SCREEN_OFF));
        idle(0);
        assertFalse("화면이 꺼지면 멈춤", v.isAnimating());
        ctx.sendBroadcast(new Intent(Intent.ACTION_SCREEN_ON));
        idle(0);
        assertTrue("화면이 켜지면 다시", v.isAnimating());
        sc.destroy();
    }

    @Test
    public void overlayHidesWhileAppOrWallpaperShowsTheField() {
        ServiceController<HeroOverlayService> sc = startOverlay();
        HeroOverlayService.OverlayView v = sc.get().view;
        idle(500);
        assertEquals(View.VISIBLE, v.getVisibility());
        Field.appShowing = true;
        idle(500);
        assertEquals("앱 필드화면이 보이면 숨음 (필드화면은 하나)", View.INVISIBLE, v.getVisibility());
        assertFalse(v.isAnimating());
        Field.appShowing = false;
        idle(500);
        assertEquals(View.VISIBLE, v.getVisibility());
        Field.wallpaperShowing.incrementAndGet();
        idle(500);
        assertEquals("라이브 배경화면이 보이면 숨음", View.INVISIBLE, v.getVisibility());
        Field.wallpaperShowing.decrementAndGet();
        idle(500);
        assertEquals(View.VISIBLE, v.getVisibility());
        sc.destroy();
    }

    @Test
    public void overlayNotificationHideButtonTurnsItOff() {
        ShadowSettings.setCanDrawOverlays(true);
        HeroOverlayService.start(ctx);
        assertEquals("1", Store.prefs(ctx).getString(HeroOverlayService.PREF_ON, null));
        Intent started = Shadows.shadowOf((Application) ctx).getNextStartedService();
        assertNotNull(started);
        ServiceController<HeroOverlayService> sc = Robolectric.buildService(HeroOverlayService.class, started).create().startCommand(0, 1);
        HeroOverlayService svc = sc.get();
        Notification n = Shadows.shadowOf(svc).getLastForegroundNotification();
        assertNotNull(n);
        assertTrue((n.flags & Notification.FLAG_ONGOING_EVENT) != 0);
        NotificationChannel ch = svc.getSystemService(NotificationManager.class).getNotificationChannel(n.getChannelId());
        assertEquals(NotificationManager.IMPORTANCE_LOW, ch.getImportance());
        ShadowPendingIntent pi = Shadows.shadowOf(n.actions[0].actionIntent);
        Intent hide = pi.getSavedIntent();
        assertEquals(HeroOverlayService.ACTION_STOP, hide.getAction());
        sc.withIntent(hide).startCommand(0, 2);
        assertTrue(Shadows.shadowOf(svc).isStoppedBySelf());
        assertEquals("0", Store.prefs(ctx).getString(HeroOverlayService.PREF_ON, null));
        sc.destroy();
        HeroOverlayService.stop(ctx);
        assertNotNull(Shadows.shadowOf((Application) ctx).getNextStoppedService());
    }

    /** 다른 앱(일반 목록 화면) 모양 */
    private static Bitmap fakeApp(int w, int h, float d, int nav) {
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        c.drawColor(Color.parseColor("#f1f3f5"));
        float status = 28 * d;
        float bar = 56 * d;
        p.setColor(Color.parseColor("#3b5bdb"));
        c.drawRect(0, 0, w, status + bar, p);
        int[] accents = {0xffff8787, 0xff69db7c, 0xff74c0fc, 0xffffd43b, 0xffb197fc, 0xff63e6be};
        float y = status + bar + 12 * d;
        for (int i = 0; y < h - nav; i++, y += 96 * d) {
            p.setColor(Color.WHITE);
            c.drawRoundRect(new RectF(12 * d, y, w - 12 * d, y + 84 * d), 14 * d, 14 * d, p);
            p.setColor(accents[i % accents.length]);
            c.drawCircle(42 * d, y + 42 * d, 20 * d, p);
            p.setColor(0xff343a40);
            c.drawRoundRect(new RectF(74 * d, y + 22 * d, (150 + (i * 37) % 110) * d, y + 34 * d), 6 * d, 6 * d, p);
            p.setColor(0xffadb5bd);
            c.drawRoundRect(new RectF(74 * d, y + 46 * d, w - (40 + (i * 23) % 80) * d, y + 56 * d), 5 * d, 5 * d, p);
        }
        p.setColor(Color.parseColor("#f8f9fa"));
        c.drawRect(0, h - nav, w, h, p);
        return b;
    }

    @Test
    @Config(qualifiers = "w360dp-h800dp-xhdpi")
    public void overlayOverAnotherApp() throws Exception {
        ServiceController<HeroOverlayService> sc = startOverlay();
        HeroOverlayService svc = sc.get();
        idle(100);
        HeroOverlayService.OverlayView v = svc.view;
        WindowManager.LayoutParams lp = svc.params;
        layOut(v, lp);
        int w = ctx.getResources().getDisplayMetrics().widthPixels;
        int h = ctx.getResources().getDisplayMetrics().heightPixels;
        float d = ctx.getResources().getDisplayMetrics().density;
        Bitmap app = fakeApp(w, h, d, lp.y);
        int top = h - lp.y - lp.height;
        Paint win = new Paint();
        win.setAlpha(Math.round(lp.alpha * 255));
        Bitmap shot = null;
        for (int f = 0; f < 60; f++) {
            if (f == 30) Field.get(ctx).event(new JSONObject().put("type", "reward").put("xp", 20).put("gold", 8));
            ShadowSystemClock.advanceBy(Duration.ofMillis(50));
            Bitmap strip = frame(v);
            shot = app.copy(Bitmap.Config.ARGB_8888, true);
            new Canvas(shot).drawBitmap(strip, 0, top, win);
        }
        assertEquals("띠 위쪽 앱 화면은 그대로", app.getPixel(w / 2, top / 2), shot.getPixel(w / 2, top / 2));
        int changed = 0;
        for (int y = top; y < top + lp.height; y += 2) {
            for (int x = 0; x < w; x += 2) if (shot.getPixel(x, y) != app.getPixel(x, y)) changed++;
        }
        assertTrue("용사 · 슬라임이 앱 화면 위에 보여야 함", changed > 100);
        save(shot, "overlay-over-app.png");
        sc.destroy();
    }

    // ── 앱 안 필드화면 ───────────────────────────────

    @Test
    public void appFieldViewSitsExactlyInTheStrip() throws Exception {
        Field.get(ctx).setup(new JSONObject(SETUP));
        // 앱 화면처럼: 부모(웹 화면이 들어 있는 곳) 맨 뒤에 필드 뷰
        FrameLayout parent = new FrameLayout(ctx);
        FieldView fv = new FieldView(ctx);
        parent.addView(fv, 0, new ViewGroup.MarginLayoutParams(0, 0));
        int w = 1080;
        int h = 2400;
        Runnable layout = () -> {
            parent.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
            parent.layout(0, 0, w, h);
        };
        layout.run();
        assertFalse("자리를 알기 전에는 그리지 않음", fv.isShowing());
        fv.place(0, 1900, 1080, 294, 0xff17151f);
        layout.run();
        assertEquals("띠 자리에 딱 맞게", 1900, fv.getTop());
        assertEquals(294, fv.getHeight());
        assertEquals(1080, fv.getWidth());
        assertTrue(fv.isShowing());
        Bitmap b = null;
        for (int i = 0; i < 40; i++) {
            ShadowSystemClock.advanceBy(Duration.ofMillis(50));
            b = frame(parent);
        }
        assertEquals("필드화면 밖은 앱 바탕색", 0xff17151f, b.getPixel(500, 500));
        assertNotEquals("필드화면 안은 필드(하늘 · 풀밭)", 0xff17151f, b.getPixel(500, 1900 + 290));
        // 다른 앱처럼 그려진 필드와 픽셀까지 같음 (같은 필드 · 같은 그림)
        Bitmap alone = render(Field.get(ctx), FieldRenderer.STRIP, 1080, 294);
        assertTrue("앱 필드화면 = 같은 필드 그림", Bitmap.createBitmap(b, 0, 1900, 1080, 294).sameAs(alone));
        // 필드화면을 누르면 같은 필드에 닿는다 (용사 위치)
        Field f = Field.get(ctx);
        f.slimes.clear();
        FieldRenderer r = fv.renderer();
        float hx = r.ox + f.hero.x * r.S;
        float hy = r.groundY() - 8 * r.S;
        assertEquals("hero", fv.tap(hx, hy));
        save(Bitmap.createBitmap(b, 0, 1800, 1080, 600), "app-field-view.png");
        // 밝은 테마로 바뀌면 바탕색도
        fv.place(0, 1900, 1080, 294, 0xfff6f2e7);
        layout.run();
        assertEquals(0xfff6f2e7, frame(parent).getPixel(500, 500));
    }

    /** FIELD_FRAMES 가 있으면 한 장면씩 저장 (움짤 제작용): 사냥 → 쓰러짐 → 여관 → 식당 → 사냥터 → 레이드 → 복귀 */
    @Test
    public void exportFieldStory() throws Exception {
        if (System.getenv("FIELD_FRAMES") == null) return;
        Field f = field();
        FieldRenderer strip = new FieldRenderer(ctx, FieldRenderer.STRIP);
        strip.layout(0, 0, 1080, 294, 2.625f);
        FieldRenderer wall = new FieldRenderer(ctx, FieldRenderer.WALLPAPER);
        wall.layout(0, 0, 1080, 2400, 2.625f);
        FieldRenderer over = new FieldRenderer(ctx, FieldRenderer.OVERLAY);
        over.layout(0, 0, 1080, 385, 2.625f);
        FieldRenderer wid = new FieldRenderer(ctx, FieldRenderer.WIDGET);
        wid.camW = WidgetFrames.CAM_W;
        wid.camH = WidgetFrames.CAM_H;
        wid.density = 2.625f;
        Bitmap sb = Bitmap.createBitmap(1080, 294, Bitmap.Config.ARGB_8888);
        Bitmap wb = Bitmap.createBitmap(1080, 2400, Bitmap.Config.ARGB_8888);
        Bitmap ob = Bitmap.createBitmap(1080, 385, Bitmap.Config.ARGB_8888);
        Bitmap gb = Bitmap.createBitmap(WidgetFrames.CAM_W * 4, WidgetFrames.CAM_H * 4, Bitmap.Config.ARGB_8888);
        int[] n = {0};
        Runnable shot = () -> {
            try {
                sb.eraseColor(0);
                strip.draw(new Canvas(sb), f);
                wb.eraseColor(0);
                wall.draw(new Canvas(wb), f);
                ob.eraseColor(0);
                over.draw(new Canvas(ob), f);
                wid.widgetFrame(f, gb);
                String k = String.format(Locale.ROOT, "%04d", n[0]++);
                save(sb, "field-frames/strip/f" + k + ".png");
                save(Bitmap.createScaledBitmap(wb, 540, 1200, false), "field-frames/wall/f" + k + ".png");
                save(ob, "field-frames/overlay/f" + k + ".png");
                save(gb, "field-frames/widget/f" + k + ".png");
            } catch (Exception e) {
                throw new RuntimeException(e);
            }
        };
        java.util.function.LongConsumer film = (ms) -> {
            for (long t = 0; t < ms; t += 100) {
                run(f, 100);
                shot.run();
            }
        };
        film.accept(6000);
        f.event(new JSONObject().put("type", "reward").put("xp", 30).put("gold", 12)
                .put("item", new JSONObject().put("slot", "weapon").put("rarity", "epic").put("name", "별빛 검")));
        film.accept(5000);
        Field.Slime s = new Field.Slime();
        s.atk = 9999;
        s.x = f.hero.x + 4;
        s.face = -1;
        s.kind = "normal";
        s.color = "purple";
        f.hitHero(s);
        film.accept(9000);
        f.hero.hp = f.maxHp - 2;
        film.accept(24000);
        long startAt = Field.wall() + 4000;
        f.setActivity(raid(startAt, 2400, 70));
        film.accept(16000);
        f.event(new JSONObject().put("type", "bossExtra").put("key", "raid:" + startAt).put("extra", 1600));
        film.accept(9000);
        f.event(new JSONObject().put("type", "result").put("kind", "raid").put("win", true));
        f.setActivity(null);
        film.accept(7000);
    }
}
