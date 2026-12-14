package com.abdullahcheema.birthdayreminder

import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File

@CapacitorPlugin(name = "BirthdayAlarmPlugin")
class BirthdayAlarmPlugin : Plugin() {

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

        val record = ScheduledAlarmRecord(
            alarmId = alarmId,
            birthdayId = birthdayId,
            personName = personName,
            relationship = relationship,
            triggerAtMillis = triggerAtMillis,
            ringtonePath = ringtonePath,
            ringtoneName = ringtoneName,
            message = message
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
            val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                data = Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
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
            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        }
        call.resolve()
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

        val targetFile = File(dir, ringtoneId)
        val bytes = Base64.decode(base64Data, Base64.DEFAULT)
        targetFile.writeBytes(bytes)

        call.resolve(JSObject().put("nativePath", targetFile.absolutePath))
    }
}
