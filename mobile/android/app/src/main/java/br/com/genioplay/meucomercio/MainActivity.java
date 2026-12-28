package br.com.genioplay.meucomercio;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import android.os.Bundle;
import android.webkit.WebView;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle state) {
        registerPlugin(StorePrint.class);
        super.onCreate(state);
        bridge.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                android.net.Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme()) && "meucomercio.genioplay.com.br".equals(uri.getHost())
                    && uri.getPath() != null && (uri.getPath().startsWith("/api/") || uri.getPath().equals("/android/version.json"))) return null;
                return super.shouldInterceptRequest(view, request);
            }
        });
    }
}
