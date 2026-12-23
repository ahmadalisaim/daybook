package com.daybook.desktop

import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import androidx.activity.SystemBarStyle
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.webkit.WebView

class MainActivity : TauriActivity() {
  private var journalWebView: WebView? = null

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    journalWebView = webView
    webView.setBackgroundColor(if (getSharedPreferences("daybook-appearance", MODE_PRIVATE).getBoolean("dark", false)) Color.rgb(29,36,30) else Color.rgb(250,249,245))
  }

  override fun onPause() {
    journalWebView?.evaluateJavascript("window.dispatchEvent(new Event('daybook-background'))", null)
    super.onPause()
  }

  override fun onResume() {
    super.onResume()
    applyAppearance(getSharedPreferences("daybook-appearance", MODE_PRIVATE).getBoolean("dark", false))
    journalWebView?.evaluateJavascript("window.dispatchEvent(new Event('daybook-foreground'))", null)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    applyAppearance(getSharedPreferences("daybook-appearance", MODE_PRIVATE).getBoolean("dark", false))
    super.onCreate(savedInstanceState)
  }

  fun applyAppearance(dark: Boolean) {
    val background = if (dark) Color.rgb(29,36,30) else Color.rgb(250,249,245)
    window.setBackgroundDrawable(ColorDrawable(background))
    journalWebView?.setBackgroundColor(background)
    enableEdgeToEdge(
      statusBarStyle = if (dark) SystemBarStyle.dark(Color.TRANSPARENT) else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
      navigationBarStyle = if (dark) SystemBarStyle.dark(Color.TRANSPARENT) else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
    )
  }
}
