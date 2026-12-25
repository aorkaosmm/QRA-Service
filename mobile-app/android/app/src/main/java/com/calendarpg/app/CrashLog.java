package com.calendarpg.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;

/**
 * 앱이 꺼질 때 오류 내용을 파일로 남기고, 다음 실행 때 한 번 보여 준다 (복사해서 보내 줄 수 있게).
 * 개인 정보는 담지 않는다: 오류 종류와 코드 위치만.
 */
final class CrashLog {
    private static final String FILE = "last-crash.txt";

    private CrashLog() {}

    static void install(Context ctx) {
        final Context app = ctx.getApplicationContext();
        final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
        if (prev instanceof Handler) return;
        Thread.setDefaultUncaughtExceptionHandler(new Handler(app, prev));
    }

    static void save(Context ctx, Throwable t) {
        try {
            StringWriter sw = new StringWriter();
            t.printStackTrace(new PrintWriter(sw));
            String text = "CalendaRPG " + BuildConfig.VERSION_NAME + " (" + BuildConfig.VERSION_CODE + ") · Android "
                + android.os.Build.VERSION.RELEASE + " · " + android.os.Build.MODEL + "\n" + sw;
            if (text.length() > 6000) text = text.substring(0, 6000);
            try (FileOutputStream out = new FileOutputStream(new File(ctx.getFilesDir(), FILE))) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
            }
        } catch (Throwable ignored) {
            // 기록 실패는 무시
        }
    }

    static void showIfAny(Activity a) {
        File f = new File(a.getFilesDir(), FILE);
        if (!f.exists()) return;
        String text;
        try {
            text = new String(java.nio.file.Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
        } catch (Throwable t) {
            text = String.valueOf(t);
        }
        //noinspection ResultOfMethodCallIgnored
        f.delete();
        final String body = text;
        Lang.load(a);
        a.runOnUiThread(() -> new AlertDialog.Builder(a)
            .setTitle(Lang.t("지난번에 앱이 오류로 꺼졌어요"))
            .setMessage(body.length() > 1500 ? body.substring(0, 1500) + "…" : body)
            .setPositiveButton(Lang.t("오류 내용 복사"), (d, w) -> {
                ClipboardManager cm = (ClipboardManager) a.getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("CalendaRPG crash", body));
                Toast.makeText(a, Lang.t("복사했어요"), Toast.LENGTH_SHORT).show();
            })
            .setNegativeButton(Lang.t("닫기"), null)
            .show());
    }

    private static final class Handler implements Thread.UncaughtExceptionHandler {
        private final Context app;
        private final Thread.UncaughtExceptionHandler prev;

        Handler(Context app, Thread.UncaughtExceptionHandler prev) {
            this.app = app;
            this.prev = prev;
        }

        @Override
        public void uncaughtException(Thread th, Throwable e) {
            save(app, e);
            if (prev != null) prev.uncaughtException(th, e);
        }
    }
}
