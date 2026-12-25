package com.calendarpg.app;

import android.Manifest;
import android.content.ContentUris;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONException;

/**
 * 휴대폰 캘린더(구글 캘린더 등) 읽기 전용. 제목 · 시작 · 끝 · 종일 여부만 읽고, 설명 · 장소 · 참석자는 읽지 않는다.
 * 사용자가 설정에서 불러오기를 켰을 때만 권한을 묻는다.
 */
@CapacitorPlugin(name = "CalendaCalendar", permissions = {
    @Permission(alias = "calendar", strings = { Manifest.permission.READ_CALENDAR })
})
public class CalendarPlugin extends Plugin {
    static final int MAX_ROWS = 1000;

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(granted());
    }

    @PluginMethod
    public void ask(PluginCall call) {
        if (getPermissionState("calendar") == PermissionState.GRANTED) call.resolve(granted());
        else requestPermissionForAlias("calendar", call, "asked");
    }

    @PermissionCallback
    private void asked(PluginCall call) {
        call.resolve(granted());
    }

    private JSObject granted() {
        JSObject o = new JSObject();
        o.put("granted", getPermissionState("calendar") == PermissionState.GRANTED);
        return o;
    }

    @PluginMethod
    public void calendars(PluginCall call) {
        JSArray list = new JSArray();
        String[] cols = { CalendarContract.Calendars._ID, CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
            CalendarContract.Calendars.ACCOUNT_NAME, CalendarContract.Calendars.OWNER_ACCOUNT, CalendarContract.Calendars.VISIBLE };
        try (Cursor c = getContext().getContentResolver().query(CalendarContract.Calendars.CONTENT_URI, cols, null, null, null)) {
            while (c != null && c.moveToNext()) {
                JSObject o = new JSObject();
                o.put("id", c.getString(0));
                o.put("name", c.getString(1));
                o.put("account", c.getString(2));
                o.put("owner", c.getString(3));
                o.put("visible", c.getInt(4) == 1);
                list.put(o);
            }
        } catch (SecurityException e) {
            call.reject("permission");
            return;
        } catch (RuntimeException e) {
            call.reject("read");
            return;
        }
        JSObject r = new JSObject();
        r.put("calendars", list);
        call.resolve(r);
    }

    /** from · to = 읽을 기간(ms), ids = 고른 캘린더 번호 */
    @PluginMethod
    public void events(PluginCall call) {
        Long from = call.getLong("from");
        Long to = call.getLong("to");
        JSArray ids = call.getArray("ids");
        if (from == null || to == null || ids == null) {
            call.reject("args");
            return;
        }
        Uri.Builder b = CalendarContract.Instances.CONTENT_URI.buildUpon();
        ContentUris.appendId(b, from);
        ContentUris.appendId(b, to);
        String[] cols = { CalendarContract.Instances.TITLE, CalendarContract.Instances.BEGIN, CalendarContract.Instances.END,
            CalendarContract.Instances.ALL_DAY };
        JSArray list = new JSArray();
        try {
            String[] args = new String[ids.length()];
            for (int i = 0; i < args.length; i++) args[i] = ids.getString(i);
            if (args.length > 0) {
                String sel = CalendarContract.Instances.CALENDAR_ID + " IN (" + marks(args.length) + ")";
                try (Cursor c = getContext().getContentResolver().query(b.build(), cols, sel, args, CalendarContract.Instances.BEGIN + " ASC")) {
                    if (c == null) {
                        call.reject("read");
                        return;
                    }
                    while (c.moveToNext() && list.length() < MAX_ROWS) {
                        JSObject o = new JSObject();
                        o.put("title", c.getString(0) == null ? "" : c.getString(0));
                        o.put("begin", c.getLong(1));
                        o.put("end", c.getLong(2));
                        o.put("allDay", c.getInt(3) == 1);
                        list.put(o);
                    }
                }
            }
        } catch (SecurityException e) {
            call.reject("permission");
            return;
        } catch (JSONException | RuntimeException e) {
            call.reject("read");
            return;
        }
        JSObject r = new JSObject();
        r.put("events", list);
        call.resolve(r);
    }

    static String marks(int n) {
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < n; i++) s.append(i == 0 ? "?" : ",?");
        return s.toString();
    }
}
