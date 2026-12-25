package com.calendarpg.app;

import android.content.Context;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * 네이티브 화면(필드 · 위젯 · 배경화면)의 한국어 · 영어. 앱에서 고른 언어(설정 › 계정 › 언어)를 따르고, 아직 안 골랐으면 기기 언어.
 * 웹 화면은 빌드할 때 i18n/en.json 으로 바뀐다 (scripts/i18n.mjs).
 */
final class Lang {
    /** 앱(web/app.js)이 고른 언어를 남기는 자리 */
    static final String PREF = "calendar_rpg_lang";
    static volatile boolean en;
    private static final Map<String, String> EN = new HashMap<>();
    private static final String[] WD_KO = {"일", "월", "화", "수", "목", "금", "토"};
    private static final String[] WD_EN = {"Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"};

    private Lang() {}

    static void load(Context c) {
        String v = Store.prefs(c).getString(PREF, null);
        en = v == null || v.isEmpty() ? !"ko".equals(Locale.getDefault().getLanguage()) : "en".equals(v);
    }

    /** 한국어 문구 → 지금 언어 (영어가 없으면 한국어 그대로) */
    static String t(String ko) {
        if (!en) return ko;
        String s = EN.get(ko);
        return s == null ? ko : s;
    }

    /** 요일 (0 = 일요일) */
    static String wd(int i) {
        return (en ? WD_EN : WD_KO)[i];
    }

    private static void put(String ko, String e) {
        EN.put(ko, e);
    }

    static {
        put("오늘도 힘내요!", "You can do it today!");
        put("격분!", "Enraged!");
        put("쓰러졌다…", "Fainted…");
        put("처형!", "Execute!");
        put(" 등장!", " appears!");
        put("여관으로 옮겨지는 중…", "Being carried to the inn…");
        put("여관에서 깨어났다…", "Woke up at the inn…");
        put("아야야… 조금만 쉬자", "Ouch… just a little rest");
        put("붕대 감으니 좀 낫네", "The bandage helps a bit");
        put("다 나았다! 배고파~ 밥 먹으러 가자", "All better! I'm hungry~ time to eat");
        put("수프랑 고기 주세요!", "Soup and meat, please!");
        put("맛있게 드세요~", "Enjoy your meal~");
        put("냠냠", "Nom nom");
        put("다시 사냥터로!", "Back to the hunt!");
        put("튼튼해졌다!", "Feeling strong!");
        put("던전", "Dungeon");
        put("보스", "Boss");
        put(" 출발!", ", here I come!");
        put(" 도착! ", ": arrived! ");
        put(" 도착!", ": arrived!");
        put("쓰러졌다! 파티가 이어서 싸운다", "Down! The party fights on");
        put("「", "");
        put("」", "");
        put("돌아가자!", "Let's head back!");
        put("레이드 끝!", "Raid over!");
        put("토벌 성공!", "Raid cleared!");
        put("후퇴…", "Retreat…");
        put("토벌 실패…", "Raid failed…");
        put("딜 ", "DPS rank ");
        put("위!", "!");
        put("필드 보스 끝!", "Field Boss over!");
        put("보석 ", "Got ");
        put("개 획득!", " gem shards!");
        put("사냥 끝!", "Hunt over!");
        put("사냥터 도착!", "Back at the hunting ground!");
        put("레이드에서 쓰러졌다!", "Down in the raid!");
        put("쓰러졌다! 여관으로 옮겨지는 중…", "Fainted! Being carried to the inn…");
        put("여관 식당에서 밥 먹는 중", "Eating at the inn");
        put("여관에서 회복 중 · HP ", "Resting at the inn · HP ");
        put(" 가는 중", ": on the way");
        put("사냥터로 돌아가는 중", "Heading back to hunt");
        put(" 토벌!", " defeated!");
        put(" 전투 중 · 보스 ", " fight · boss ");
        put("에서 보석 사냥 중", ": hunting gems");
        put("단계 ", " · ");
        put("에서 사냥 중", " · hunting");
        put("사냥터에서 슬라임 사냥 중", "Hunting slimes");
        put("마지막 사냥터의 보스를 쓰러뜨렸다!", "The last hunting ground's boss is down!");
        put("단계 「", " · ");
        put("용사 Lv.1", "Hero Lv.1");
        put("앱을 열어 모험을 시작하세요", "Open the app to start your adventure");
        put("용사", "Hero");
        put("  ·  광고 ", "  ·  Ads ");
        put("앱을 한 번 열면 달력이 보여요", "Open the app once to see your calendar");
        put("오늘 임무 ", "Today's quests ");
        put("2층 객실", "2F Rooms");
        put("여관 식당", "Inn Diner");
        put("← 사냥터", "← Hunting ground");
        put("앱을 한 번 열면 오늘의 임무가 여기에 보여요", "Open the app once and today's quests show here");
        put("오늘 임무가 없어요 · 앱에서 추가해 보세요", "No quests today · add some in the app");
        put("보상 대기 ", "Rewards waiting: ");
        put("개 · 앱을 열면 받아요", " · open the app to claim");
        put("지난번에 앱이 오류로 꺼졌어요", "The app closed with an error last time");
        put("오류 내용 복사", "Copy details");
        put("복사했어요", "Copied");
        put("닫기", "Close");
    }
}
