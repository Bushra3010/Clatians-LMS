package com.clatians.student;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    // Same colour as the app background, so the strips behind the status bar and the
    // navigation bar blend in with the page.
    private static final int BAR_BACKGROUND = Color.parseColor("#EEF1FB");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Block screenshots and screen recording across the whole app. Android shows
        // a black screen in recordings, screenshots, casting and the recent-apps preview.
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        // Keep the layout at its designed size even when the phone's font size or
        // display zoom is turned up — otherwise text overflows cards and the app looks zoomed in.
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().getSettings().setTextZoom(100);
            getBridge().getWebView().getSettings().setSupportZoom(false);
            getBridge().getWebView().getSettings().setBuiltInZoomControls(false);
        }
        keepContentInsideSystemBars();
    }

    /**
     * Android 15+ draws apps edge to edge, and because the site asks for viewport-fit=cover
     * Capacitor lets the page run under the status bar, the camera cutout and the gesture /
     * button bar. Many screens don't pad for that, so their headers and bottom buttons were
     * cut off. Here the app itself keeps the page between the bars on every Android version:
     * the window is padded by the bar sizes (and by the keyboard when it is open), and the
     * page is told the insets are zero so nothing is padded twice.
     * This replaces the listener Capacitor's SystemBars plugin set in super.onCreate().
     */
    private void keepContentInsideSystemBars() {
        View decor = getWindow().getDecorView();
        decor.setBackgroundColor(BAR_BACKGROUND);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), decor);
        bars.setAppearanceLightStatusBars(true); // dark icons on the light strip
        bars.setAppearanceLightNavigationBars(true);

        ViewCompat.setOnApplyWindowInsetsListener(decor, (v, insets) -> {
            int types = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
            Insets sys = insets.getInsets(types);
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            boolean keyboardOpen = insets.isVisible(WindowInsetsCompat.Type.ime());
            v.setPadding(sys.left, sys.top, sys.right, keyboardOpen ? Math.max(ime.bottom, sys.bottom) : sys.bottom);
            // Not CONSUMED: that stops the WebView recalculating env(safe-area-inset-*)
            // (https://issues.chromium.org/issues/461332423), so zero them explicitly.
            return new WindowInsetsCompat.Builder(insets).setInsets(types, Insets.NONE).build();
        });
        decor.requestApplyInsets();
    }
}
