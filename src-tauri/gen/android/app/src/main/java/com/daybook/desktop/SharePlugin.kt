package com.daybook.desktop

import android.app.Activity
import android.content.Intent
import androidx.core.content.FileProvider
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
import java.io.File

@InvokeArg
class ShareArgs {
    var filename: String = "daybook-export.json"
    var content: String = ""
    var mime: String = "application/json"
}

@TauriPlugin
class SharePlugin(private val activity: Activity) : Plugin(activity) {
    @Command
    fun appearance(invoke: Invoke) {
        val args = invoke.parseArgs(AppearanceArgs::class.java)
        activity.runOnUiThread {
            activity.getSharedPreferences("daybook-appearance", Activity.MODE_PRIVATE).edit().putBoolean("dark", args.dark).apply()
            (activity as? MainActivity)?.applyAppearance(args.dark)
            invoke.resolve()
        }
    }
    @Command
    fun share(invoke: Invoke) {
        val args = invoke.parseArgs(ShareArgs::class.java)
        activity.runOnUiThread {
            try {
                val directory = File(activity.cacheDir, "daybook-exports").apply { mkdirs() }
                directory.listFiles()?.forEach { it.delete() }
                val file = File(directory, File(args.filename).name.take(100))
                file.writeText(args.content, Charsets.UTF_8)
                val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = args.mime
                    putExtra(Intent.EXTRA_STREAM, uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                activity.startActivity(Intent.createChooser(intent, "Save or share Daybook export"))
                invoke.resolve()
            } catch (e: Exception) {
                invoke.reject("Could not share the export: ${e.message}")
            }
        }
    }
}

@InvokeArg
class AppearanceArgs { var dark: Boolean = false }
