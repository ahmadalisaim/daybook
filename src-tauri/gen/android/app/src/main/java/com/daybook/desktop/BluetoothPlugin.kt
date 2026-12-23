package com.daybook.desktop

import android.Manifest
import android.app.Activity
import android.bluetooth.BluetoothManager
import android.os.Build
import app.tauri.plugin.JSObject
import app.tauri.PermissionState
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
import org.json.JSONArray
import org.json.JSONObject
import java.io.DataInputStream
import java.io.DataOutputStream
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@InvokeArg
class BluetoothExchangeArgs {
    var address: String = ""
    var payload: String = ""
    var service: String = ""
}

@TauriPlugin(permissions = [Permission(strings = [Manifest.permission.BLUETOOTH_CONNECT], alias = "bluetooth")])
class BluetoothPlugin(private val activity: Activity) : Plugin(activity) {
    private val worker = Executors.newSingleThreadExecutor()
    private val timer = Executors.newSingleThreadScheduledExecutor()
    private val serviceId = UUID.fromString("caf68c7b-30f5-4df0-b98b-8c516ec9db32")
    private val maxFrame = 16 * 1024 * 1024
    private fun allowed() = Build.VERSION.SDK_INT < 31 || getPermissionState("bluetooth") == PermissionState.GRANTED

    @Command
    fun devices(invoke: Invoke) {
        if (!allowed()) {
            activity.runOnUiThread { requestPermissionForAlias("bluetooth", invoke, "devicesPermission") }
            return
        }
        listDevices(invoke)
    }

    @PermissionCallback
    fun devicesPermission(invoke: Invoke) {
        if (!allowed()) invoke.reject("Allow Nearby devices to sync through Bluetooth. You can change this in Android app permissions.")
        else listDevices(invoke)
    }

    @Suppress("MissingPermission")
    private fun listDevices(invoke: Invoke) {
        try {
            val adapter = activity.getSystemService(BluetoothManager::class.java)?.adapter
                ?: throw Exception("This phone does not support Bluetooth.")
            if (!adapter.isEnabled) throw Exception("Turn on Bluetooth, then try again.")
            val devices = JSONArray()
            adapter.bondedDevices.sortedBy { it.name ?: it.address }.forEach {
                devices.put(JSONObject().put("address", it.address).put("name", it.name ?: it.address))
            }
            invoke.resolve(JSObject().apply { put("devices", devices) })
        } catch (e: Exception) { invoke.reject(e.message ?: "Could not list paired devices.") }
    }

    @Command
    @Suppress("MissingPermission")
    fun exchange(invoke: Invoke) {
        if (!allowed()) { invoke.reject("Choose your PC first and allow Nearby devices."); return }
        val args = invoke.parseArgs(BluetoothExchangeArgs::class.java)
        if (args.service != serviceId.toString() || args.payload.toByteArray(Charsets.UTF_8).size > maxFrame) {
            invoke.reject("Invalid Bluetooth transfer."); return
        }
        worker.execute {
            try {
                val adapter = activity.getSystemService(BluetoothManager::class.java)?.adapter
                    ?: throw Exception("Bluetooth is unavailable.")
                if (!adapter.isEnabled) throw Exception("Turn on Bluetooth, then try again.")
                val device = adapter.bondedDevices.firstOrNull { it.address == args.address }
                    ?: throw Exception("Pair your PC in Android Bluetooth settings first.")
                device.createRfcommSocketToServiceRecord(serviceId).use { socket ->
                    val timeout = timer.schedule({ try { socket.close() } catch (_: Exception) {} }, 45, TimeUnit.SECONDS)
                    try {
                        socket.connect()
                        val bytes = args.payload.toByteArray(Charsets.UTF_8)
                        val output = DataOutputStream(socket.outputStream)
                        output.writeInt(bytes.size)
                        output.write(bytes)
                        output.flush()
                        val input = DataInputStream(socket.inputStream)
                        val size = input.readInt()
                        if (size <= 0 || size > maxFrame) throw Exception("Bluetooth response is too large.")
                        val response = ByteArray(size)
                        input.readFully(response)
                        invoke.resolve(JSObject().apply { put("payload", String(response, Charsets.UTF_8)) })
                    } finally { timeout.cancel(false) }
                }
            } catch (e: Exception) {
                invoke.reject("Bluetooth transfer stopped. Keep both apps open, enable Bluetooth sync on the PC, and stay nearby. ${e.message ?: ""}")
            }
        }
    }
}
