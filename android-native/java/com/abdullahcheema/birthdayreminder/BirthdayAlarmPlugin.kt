package com.abdullahcheema.birthdayreminder

import android.Manifest
import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.util.Base64
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.File

@CapacitorPlugin(
    name = "BirthdayAlarmPlugin",
    permissions = [
        Permission(
            strings = [Manifest.permission.POST_NOTIFICATIONS],
            alias = "notifications"
        )
    ]
)
class BirthdayAlarmPlugin : Plugin() {

    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    override fun load() {
        super.load()
        registerReconnectMissedCheck()
        val ctx = context ?: return
        try {
            AlarmStorage.checkAndNotifyMissedAlarms(ctx)
        } catch (_: Exception) {
            // Safe guard
        }
    }

    override fun handleOnResume() {
        super.handleOnResume()
        val ctx = context ?: return
        try {
            AlarmStorage.checkAndNotifyMissedAlarms(ctx)
        } catch (_: Exception) {
            // Safe guard
        }
    }

    override fun handleOnDestroy() {
        unregisterReconnectMissedCheck()
        super.handleOnDestroy()
    }

    private fun registerReconnectMissedCheck() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return
        val ctx = context ?: return
        try {
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val cb = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    try {
                        AlarmStorage.checkAndNotifyMissedAlarms(ctx.applicationContext)
                    } catch (_: Exception) {
                        // Safe guard
                    }
                }
            }
            cm.registerDefaultNetworkCallback(cb)
            networkCallback = cb
        } catch (_: Exception) {
            // Missing ACCESS_NETWORK_STATE or OEM restriction; resume/JS check still covers it
        }
    }

    private fun unregisterReconnectMissedCheck() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return
        val cb = networkCallback ?: return
        val ctx = context ?: return
        try {
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            cm.unregisterNetworkCallback(cb)
        } catch (_: Exception) {
            // Already unregistered
        } finally {
            networkCallback = null
        }
    }

    private fun openAppDetailsFallback() {
        try {
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        } catch (_: Exception) {
            // No settings screen available on this device
        }
    }

    @PluginMethod
    fun scheduleBirthdayAlarm(call: PluginCall) {
        val alarmId = call.getInt("alarmId") ?: run {
            call.reject("alarmId is required")
            return
        }
        val birthdayId = call.getString("birthdayId") ?: ""
        val personName = call.getString("personName") ?: "Birthday"
        val relationship = call.getString("relationship") ?: "Friend"
        val triggerAtMillis = call.getLong("triggerAtMillis") ?: run {
            call.reject("triggerAtMillis is required")
            return
        }
        val ringtonePath = call.getString("ringtonePath") ?: ""
        val ringtoneName = call.getString("ringtoneName") ?: "Default Celebration Chime"
        val message = call.getString("message") ?: "Birthday Reminder"
        val photoPath = call.getString("photoPath") ?: ""
        val nickname = call.getString("nickname") ?: ""
        val birthDate = call.getString("birthDate") ?: ""
        val mobileNumber = call.getString("mobileNumber") ?: ""
        val notes = call.getString("notes") ?: ""
        val scheduleType = call.getString("scheduleType") ?: "on_birthday"
        val birthMonth = call.getInt("birthMonth") ?: 0
        val birthDay = call.getInt("birthDay") ?: 0
        val reminderHour = call.getInt("reminderHour") ?: 9
        val reminderMinute = call.getInt("reminderMinute") ?: 0

        val record = ScheduledAlarmRecord(
            alarmId = alarmId,
            birthdayId = birthdayId,
            personName = personName,
            relationship = relationship,
            triggerAtMillis = triggerAtMillis,
            ringtonePath = ringtonePath,
            ringtoneName = ringtoneName,
            message = message,
            photoPath = photoPath,
            nickname = nickname,
            birthDate = birthDate,
            mobileNumber = mobileNumber,
            notes = notes,
            scheduleType = scheduleType,
            birthMonth = birthMonth,
            birthDay = birthDay,
            reminderHour = reminderHour,
            reminderMinute = reminderMinute
        )

        AlarmStorage.saveAlarm(context, record)
        val exactScheduled = AlarmStorage.scheduleWithAlarmManager(context, record)

        val ret = JSObject().apply {
            put("scheduled", true)
            put("exact", exactScheduled)
        }
        call.resolve(ret)
    }

    @PluginMethod
    fun cancelBirthdayAlarm(call: PluginCall) {
        val alarmId = call.getInt("alarmId") ?: run {
            call.reject("alarmId is required")
            return
        }
        AlarmStorage.cancelWithAlarmManager(context, alarmId)
        AlarmStorage.removeAlarm(context, alarmId)
        call.resolve(JSObject().put("cancelled", true))
    }

    @PluginMethod
    fun checkMissedAlarms(call: PluginCall) {
        val notified = try {
            AlarmStorage.checkAndNotifyMissedAlarms(context)
        } catch (_: Exception) {
            0
        }
        call.resolve(JSObject().put("notifiedCount", notified))
    }

    @PluginMethod
    fun showNotification(call: PluginCall) {
        val title = call.getString("title") ?: "Birthday Reminder"
        val body = call.getString("body") ?: ""
        val photoPath = call.getString("photoPath") ?: ""
        val notificationId = call.getInt("notificationId") ?: ((System.currentTimeMillis() and 0x7FFFFFFF).toInt())
        BirthdayAlarmReceiver.postStandardNotification(
            context = context,
            notificationId = notificationId,
            title = title,
            body = body,
            photoPath = photoPath
        )
        call.resolve(JSObject().put("shown", true))
    }

    @PluginMethod
    fun hasNotificationPermission(call: PluginCall) {
        val granted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
        call.resolve(JSObject().put("allowed", granted))
    }

    @PluginMethod
    fun requestNotificationPermission(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (getPermissionState("notifications") == PermissionState.GRANTED) {
                call.resolve(JSObject().put("allowed", true))
            } else {
                requestPermissionForAlias("notifications", call, "notificationsCallback")
            }
        } else {
            call.resolve(JSObject().put("allowed", true))
        }
    }

    @PermissionCallback
    fun notificationsCallback(call: PluginCall) {
        val granted = getPermissionState("notifications") == PermissionState.GRANTED
        call.resolve(JSObject().put("allowed", granted))
    }

    @PluginMethod
    fun openNotificationSettings(call: PluginCall) {
        try {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            } else {
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.parse("package:${context.packageName}")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            }
            context.startActivity(intent)
        } catch (_: Exception) {
            openAppDetailsFallback()
        }
        call.resolve()
    }

    @PluginMethod
    fun canScheduleExactAlarms(call: PluginCall) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val allowed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            alarmManager.canScheduleExactAlarms()
        } else {
            true
        }
        call.resolve(JSObject().put("allowed", allowed))
    }

    @PluginMethod
    fun openExactAlarmSettings(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                    data = Uri.parse("package:${context.packageName}")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            } catch (_: Exception) {
                openAppDetailsFallback()
            }
        }
        call.resolve()
    }

    @PluginMethod
    fun canDrawOverlays(call: PluginCall) {
        val allowed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(context)
        } else {
            true
        }
        call.resolve(JSObject().put("allowed", allowed))
    }

    @PluginMethod
    fun openOverlaySettings(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val intent = Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:${context.packageName}")
                ).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            } catch (_: Exception) {
                openAppDetailsFallback()
            }
        }
        call.resolve()
    }

    @PluginMethod
    fun isIgnoringBatteryOptimizations(call: PluginCall) {
        val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        val ignoring = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pm.isIgnoringBatteryOptimizations(context.packageName)
        } else {
            true
        }
        call.resolve(JSObject().put("ignoring", ignoring))
    }

    @PluginMethod
    fun openBatteryOptimizationSettings(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:${context.packageName}")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            } catch (_: Exception) {
                openAppDetailsFallback()
            }
        }
        call.resolve()
    }

    private fun safeFileName(raw: String): String {
        return raw.replace(Regex("[^a-zA-Z0-9._-]"), "_")
    }

    @PluginMethod
    fun saveRingtoneFile(call: PluginCall) {
        val ringtoneId = call.getString("ringtoneId") ?: run {
            call.reject("ringtoneId is required")
            return
        }
        val base64Data = call.getString("base64Data") ?: run {
            call.reject("base64Data is required")
            return
        }
        val dir = File(context.filesDir, "ringtones")
        if (!dir.exists()) dir.mkdirs()

        val targetFile = File(dir, safeFileName(ringtoneId))
        val bytes = Base64.decode(base64Data, Base64.DEFAULT)
        targetFile.writeBytes(bytes)

        call.resolve(JSObject().put("nativePath", targetFile.absolutePath))
    }

    @PluginMethod
    fun savePhotoFile(call: PluginCall) {
        val birthdayId = call.getString("birthdayId") ?: run {
            call.reject("birthdayId is required")
            return
        }
        val base64Data = call.getString("base64Data") ?: run {
            call.reject("base64Data is required")
            return
        }
        val dir = File(context.filesDir, "photos")
        if (!dir.exists()) dir.mkdirs()

        val targetFile = File(dir, safeFileName(birthdayId))
        val bytes = Base64.decode(base64Data, Base64.DEFAULT)
        targetFile.writeBytes(bytes)

        call.resolve(JSObject().put("nativePath", "photos/${targetFile.name}"))
    }

    @PluginMethod
    fun deletePhotoFile(call: PluginCall) {
        val birthdayId = call.getString("birthdayId") ?: run {
            call.reject("birthdayId is required")
            return
        }
        val targetFile = File(File(context.filesDir, "photos"), safeFileName(birthdayId))
        if (targetFile.exists()) {
            targetFile.delete()
        }
        call.resolve(JSObject().put("deleted", true))
    }
}
