# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# CalendaRPG: Capacitor 플러그인 · 웹뷰 다리는 이름 · 메서드로 찾으므로 남긴다
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin public class * { *; }
-keep class org.apache.cordova.** { *; }
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-dontwarn com.getcapacitor.**

# 앱 자체 코드(필드 그리기 · 위젯 · 서비스 · 게임 연출)는 이름을 바꿔 디컴파일을 어렵게 한다.
# 매니페스트에 적힌 구성요소(액티비티 · 위젯 Provider · 서비스 · 리시버)와 @CapacitorPlugin 은
# R8 가 자동으로 / 위 규칙으로 남기므로 통째로 남기는 규칙(-keep ...app.** {*;})을 뺐다.
# 출시 스택트레이스에서 원래 파일명을 숨긴다 (매핑 파일은 CI 산출물로 따로 보관).
-renamesourcefileattribute SourceFile

# 카카오 SDK (카카오 개발 문서의 권장 규칙): 서버 응답 모델 · API 인터페이스는 이름을 유지
-keep class com.kakao.sdk.**.model.* { <fields>; }
-keep class * extends com.google.gson.TypeAdapter
-keep interface com.kakao.sdk.**.*Api
-keep,allowobfuscation,allowshrinking class retrofit2.Response
-dontwarn org.codehaus.mojo.animal_sniffer.*
# OkHttp 의 선택 TLS 모듈 (안드로이드에서는 쓰지 않음)
-dontwarn org.bouncycastle.jsse.**
-dontwarn org.conscrypt.**
-dontwarn org.openjsse.**

# 카카오 SDK 네트워크(Retrofit) · Gson: R8 전체 모드가 제네릭 타입 정보를 지우면
# "Call return type must be parameterized as Call<Foo>" 로 카카오 로그인 중 앱이 꺼진다 (retrofit#3751)
-keep,allowobfuscation,allowshrinking interface retrofit2.Call
-keep,allowobfuscation,allowshrinking class kotlin.coroutines.Continuation
-keep interface com.kakao.sdk.**.*Api { *; }
-keepclassmembers,allowshrinking,allowobfuscation interface * { @retrofit2.http.* <methods>; }
-keep,allowobfuscation,allowshrinking class com.google.gson.reflect.TypeToken
-keep,allowobfuscation,allowshrinking class * extends com.google.gson.reflect.TypeToken
-keepattributes Signature, InnerClasses, EnclosingMethod, RuntimeVisibleAnnotations, RuntimeVisibleParameterAnnotations, AnnotationDefault
