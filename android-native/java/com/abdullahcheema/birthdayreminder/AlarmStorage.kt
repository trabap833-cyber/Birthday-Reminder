package com.abdullahcheema.birthdayreminder

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

data class ScheduledAlarmRecord(
    val alarmId: Int,
    val birthdayId: String,
    val personName: String,
    val relationship: String,
    val triggerAtMillis: Long,
    val ringtonePath: String,
    val ringtoneName: String,
    val message: String,
    val photoPath: String = "",
    val nickname: String = "",
    val birthDate: String = "",
    val mobileNumber: String = "",
    val notes: String = ""
)

object AlarmStorage {
    private const val PREFS_NAME = "birthday_reminder_exact_alarms"
    private const val KEY_ALARMS = "alarms_json"

    fun saveAlarm(context: Context, record: ScheduledAlarmRecord) {
        val list = getAllAlarms(context).filterNot { it.alarmId == record.alarmId }.toMutableList()
        list.add(record)
        persistList(context, list)
    }

    fun removeAlarm(context: Context, alarmId: Int) {
        val list = getAllAlarms(context).filterNot { it.alarmId == alarmId }
        persistList(context, list)
    }

    fun getAllAlarms(context: Context): List<ScheduledAlarmRecord> {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_ALARMS, "[]") ?: "[]"
        val arr = JSONArray(raw)
        val out = mutableListOf<ScheduledAlarmRecord>()
        for (i in 0 until arr.length()) {
            val obj = arr.getJSONObject(i)
            out.add(
                ScheduledAlarmRecord(
                    alarmId = obj.getInt("alarmId"),
                    birthdayId = obj.getString("birthdayId"),
                    personName = obj.getString("personName"),
                    relationship = obj.optString("relationship", "Friend"),
                    triggerAtMillis = obj.getLong("triggerAtMillis"),
                    ringtonePath = obj.optString("ringtonePath", ""),
                    ringtoneName = obj.optString("ringtoneName", "Default Chime"),
                    message = obj.optString("message", "Birthday Reminder"),
                    photoPath = obj.optString("photoPath", ""),
                    nickname = obj.optString("nickname", ""),
                    birthDate = obj.optString("birthDate", ""),
                    mobileNumber = obj.optString("mobileNumber", ""),
                    notes = obj.optString("notes", "")
                )
            )
        }
        return out
    }

    private fun persistList(context: Context, list: List<ScheduledAlarmRecord>) {
        val arr = JSONArray()
        for (item in list) {
            val obj = JSONObject().apply {
                put("alarmId", item.alarmId)
                put("birthdayId", item.birthdayId)
                put("personName", item.personName)
                put("relationship", item.relationship)
                put("triggerAtMillis", item.triggerAtMillis)
                put("ringtonePath", item.ringtonePath)
                put("ringtoneName", item.ringtoneName)
                put("message", item.message)
                put("photoPath", item.photoPath)
                put("nickname", item.nickname)
                put("birthDate", item.birthDate)
                put("mobileNumber", item.mobileNumber)
                put("notes", item.notes)
            }
            arr.put(obj)
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_ALARMS, arr.toString())
            .apply()
    }

    fun scheduleWithAlarmManager(context: Context, record: ScheduledAlarmRecord): Boolean {
        if (record.triggerAtMillis <= System.currentTimeMillis()) return false

        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, BirthdayAlarmReceiver::class.java).apply {
            putExtra("alarmId", record.alarmId)
            putExtra("birthdayId", record.birthdayId)
            putExtra("personName", record.personName)
            putExtra("relationship", record.relationship)
            putExtra("ringtonePath", record.ringtonePath)
            putExtra("ringtoneName", record.ringtoneName)
            putExtra("message", record.message)
            putExtra("photoPath", record.photoPath)
            putExtra("nickname", record.nickname)
            putExtra("birthDate", record.birthDate)
            putExtra("mobileNumber", record.mobileNumber)
            putExtra("notes", record.notes)
        }

        val pendingIntent = PendingIntent.getBroadcast(
            context,
            record.alarmId,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarmManager.canScheduleExactAlarms()) {
            // Fallback to setAndAllowWhileIdle when SCHEDULE_EXACT_ALARM is not granted yet
            alarmManager.setAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                record.triggerAtMillis,
                pendingIntent
            )
            return false
        }

        alarmManager.setExactAndAllowWhileIdle(
            AlarmManager.RTC_WAKEUP,
            record.triggerAtMillis,
            pendingIntent
        )
        return true
    }

    fun cancelWithAlarmManager(context: Context, alarmId: Int) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, BirthdayAlarmReceiver::class.java)
        val pendingIntent = PendingIntent.getBroadcast(
            context,
            alarmId,
            intent,
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        )
        if (pendingIntent != null) {
            alarmManager.cancel(pendingIntent)
            pendingIntent.cancel()
        }
    }
}
