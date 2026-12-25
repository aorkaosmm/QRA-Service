package com.calendarpg.app;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClient.BillingResponseCode;
import com.android.billingclient.api.BillingClient.ProductType;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 구글 플레이 결제 (소비성 상품: 캘린더 패스 calendar_pass_30 · 광고 패스 ad_pass_30).
 * buy 가 끝나면 웹 화면이 패스를 지급하고 consume 을 부른다. 지급 전에 꺼진 결제는 unfinished 로 다시 찾는다.
 */
@CapacitorPlugin(name = "CalendaBilling")
public class BillingPlugin extends Plugin {
    private BillingClient client;
    private boolean connecting;
    private final List<Runnable> queue = new ArrayList<>();
    private PluginCall buying;

    @Override
    public void load() {
        client = BillingClient.newBuilder(getContext())
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .setListener((r, list) -> ui(() -> purchased(r, list)))
            .build();
    }

    @Override
    protected void handleOnDestroy() {
        if (client != null) client.endConnection();
    }

    /** 상품이 Play 에 있으면 { price }, 없으면 {} */
    @PluginMethod
    public void product(PluginCall call) {
        details(call.getString("id", ""), d -> {
            JSObject r = new JSObject();
            if (d != null && d.getOneTimePurchaseOfferDetails() != null) r.put("price", d.getOneTimePurchaseOfferDetails().getFormattedPrice());
            call.resolve(r);
        });
    }

    @PluginMethod
    public void buy(PluginCall call) {
        details(call.getString("id", ""), d -> {
            if (d == null || buying != null) {
                call.resolve(status("error"));
                return;
            }
            buying = call;
            MainActivity.covered = true;
            BillingResult r = client.launchBillingFlow(getActivity(), BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(Collections.singletonList(
                    BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d).build()))
                .build());
            if (r.getResponseCode() != BillingResponseCode.OK) purchased(r, null);
        });
    }

    private void purchased(BillingResult r, List<Purchase> list) {
        MainActivity.covered = false;
        PluginCall call = buying;
        buying = null;
        // 기다리는 호출이 없으면 (나중에 승인된 결제 등) unfinished 가 찾는다
        if (call == null) return;
        int code = r.getResponseCode();
        if (code == BillingResponseCode.OK && list != null && !list.isEmpty()) {
            Purchase p = list.get(0);
            JSObject o = status(p.getPurchaseState() == Purchase.PurchaseState.PURCHASED ? "ok" : "pending");
            o.put("token", p.getPurchaseToken());
            call.resolve(o);
        } else if (code == BillingResponseCode.USER_CANCELED) call.resolve(status("cancelled"));
        else if (code == BillingResponseCode.ITEM_ALREADY_OWNED) call.resolve(status("owned"));
        else call.resolve(status("error"));
    }

    /** 결제는 끝났는데 아직 소비 처리하지 않은 것 */
    @PluginMethod
    public void unfinished(PluginCall call) {
        connected(() -> {
            JSObject out = new JSObject();
            JSArray arr = new JSArray();
            out.put("purchases", arr);
            if (!client.isReady()) {
                call.resolve(out);
                return;
            }
            client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(ProductType.INAPP).build(), (r, list) -> {
                for (Purchase p : list) {
                    if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) continue;
                    JSObject o = new JSObject();
                    o.put("product", p.getProducts().isEmpty() ? "" : p.getProducts().get(0));
                    o.put("token", p.getPurchaseToken());
                    arr.put(o);
                }
                call.resolve(out);
            });
        });
    }

    @PluginMethod
    public void consume(PluginCall call) {
        String token = call.getString("token", "");
        connected(() -> {
            if (token.isEmpty() || !client.isReady()) {
                call.resolve(new JSObject().put("ok", false));
                return;
            }
            client.consumeAsync(ConsumeParams.newBuilder().setPurchaseToken(token).build(),
                (r, t) -> call.resolve(new JSObject().put("ok", r.getResponseCode() == BillingResponseCode.OK)));
        });
    }

    private interface OnDetails {
        void got(ProductDetails d);
    }

    private void details(String id, OnDetails cb) {
        connected(() -> {
            if (id.isEmpty() || !client.isReady()) {
                cb.got(null);
                return;
            }
            client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(Collections.singletonList(
                QueryProductDetailsParams.Product.newBuilder().setProductId(id).setProductType(ProductType.INAPP).build())).build(),
                (r, res) -> ui(() -> cb.got(res.getProductDetailsList().isEmpty() ? null : res.getProductDetailsList().get(0))));
        });
    }

    /** Play 결제 서비스에 연결한 뒤 실행 (연결하지 못해도 실행한다: 안에서 isReady 로 확인) */
    private void connected(Runnable job) {
        ui(() -> {
            if (client.isReady()) {
                job.run();
                return;
            }
            queue.add(job);
            if (connecting) return;
            connecting = true;
            client.startConnection(new BillingClientStateListener() {
                @Override
                public void onBillingSetupFinished(BillingResult r) {
                    ui(BillingPlugin.this::drain);
                }

                @Override
                public void onBillingServiceDisconnected() {
                    ui(BillingPlugin.this::drain);
                }
            });
        });
    }

    private void drain() {
        connecting = false;
        List<Runnable> jobs = new ArrayList<>(queue);
        queue.clear();
        for (Runnable j : jobs) j.run();
    }

    private void ui(Runnable r) {
        getActivity().runOnUiThread(r);
    }

    private static JSObject status(String s) {
        return new JSObject().put("status", s);
    }
}
