package com.abdullahcheema.birthdayreminder

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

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
    val notes: String = "",
    val scheduleType: String = "on_birthday",
    val birthMonth: Int = 0,
    val birthDay: Int = 0,
    val reminderHour: Int = 9,
    val reminderMinute: Int = 0
)

object AlarmStorage {
    private const val PREFS_NAME = "birthday_reminder_exact_alarms"
    private const val KEY_ALARMS = "alarms_json"
    private const val KEY_FIRED_LOG = "fired_alarms_json"
    private const val FIRED_RETENTION_MS = 14L * 24L * 60L * 60L * 1000L
    const val DEFAULT_MISSED_WINDOW_MS = 24L * 60L * 60L * 1000L

    private fun isLeapYear(year: Int): Boolean {
        return (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)
    }

    private fun effectiveDayForYear(month: Int, day: Int, year: Int): Int {
        if (month == 2 && day == 29 && !isLeapYear(year)) return 28
        val cal = Calendar.getInstance()
        cal.set(Calendar.YEAR, year)
        cal.set(Calendar.MONTH, month - 1)
        cal.set(Calendar.DAY_OF_MONTH, 1)
        val maxDay = cal.getActualMaximum(Calendar.DAY_OF_MONTH)
        return minOf(day, maxDay)
    }

    /**
     * Computes the next annual trigger timestamp strictly after fromMillis (+ 60s buffer)
     * so when a 2026 alarm rings, it immediately schedules 2027 (and handles Feb 29 leap years).
     */
    fun computeNextYearTrigger(
        birthMonth: Int,
        birthDay: Int,
        reminderHour: Int,
        reminderMinute: Int,
        scheduleType: String,
        fromMillis: Long = System.currentTimeMillis()
    ): Long? {
        if (birthMonth !in 1..12 || birthDay !in 1..31) return null
        val offsetDays = when (scheduleType) {
            "on_birthday" -> 0
            "1_day_before" -> 1
            "3_days_before" -> 3
            "7_days_before" -> 7
            else -> return null // custom / snooze alarms are one-shot
        }

        val nowCal = Calendar.getInstance().apply { timeInMillis = fromMillis }
        val startYear = nowCal.get(Calendar.YEAR)
        val minTriggerMillis = fromMillis + 60_000L

        for (year in startYear..(startYear + 2)) {
            val day = effectiveDayForYear(birthMonth, birthDay, year)
            val cal = Calendar.getInstance().apply {
                set(Calendar.YEAR, year)
                set(Calendar.MONTH, birthMonth - 1)
                set(Calendar.DAY_OF_MONTH, day)
                add(Calendar.DAY_OF_YEAR, -offsetDays)
                set(Calendar.HOUR_OF_DAY, reminderHour.coerceIn(0, 23))
                set(Calendar.MINUTE, reminderMinute.coerceIn(0, 59))
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
            }
            if (cal.timeInMillis > minTriggerMillis) {
                return cal.timeInMillis
            }
        }
        return null
    }

    private fun firedKey(alarmId: Int, triggerAtMillis: Long): String {
        return "${alarmId}:${triggerAtMillis}"
    }

    fun markAlarmFired(context: Context, alarmId: Int, triggerAtMillis: Long) {
        if (triggerAtMillis <= 0L) return
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val now = System.currentTimeMillis()
        val raw = prefs.getString(KEY_FIRED_LOG, "{}") ?: "{}"
        val obj = try {
            JSONObject(raw)
        } catch (_: Exception) {
            JSONObject()
        }

        // Prune entries older than 14 days so SharedPreferences stays small
        val staleKeys = mutableListOf<String>()
        val iter = obj.keys()
        while (iter.hasNext()) {
            val k = iter.next()
            val ts = obj.optLong(k, 0L)
            if (ts <= 0L || now - ts > FIRED_RETENTION_MS) {
                staleKeys.add(k)
            }
        }
        for (k in staleKeys) {
            obj.remove(k)
        }

        obj.put(firedKey(alarmId, triggerAtMillis), now)
        prefs.edit().putString(KEY_FIRED_LOG, obj.toString()).apply()
    }

    fun wasAlarmFired(context: Context, alarmId: Int, triggerAtMillis: Long): Boolean {
        if (triggerAtMillis <= 0L) return false
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_FIRED_LOG, "{}") ?: "{}"
        return try {
            val obj = JSONObject(raw)
            obj.has(firedKey(alarmId, triggerAtMillis))
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Checks saved alarms for any missed trigger within the past window (default 24h)
     * that did not fire yet, posts a high-priority missed-alarm notification,
     * marks it fired to avoid duplicates, and rolls recurring alarms to next year.
     */
    fun checkAndNotifyMissedAlarms(
        context: Context,
        maxPastWindowMs: Long = DEFAULT_MISSED_WINDOW_MS
    ): Int {
        val now = System.currentTimeMillis()
        val savedAlarms = getAllAlarms(context)
        var notifiedCount = 0

        for (alarm in savedAlarms) {
            if (alarm.triggerAtMillis > now) continue

            val elapsed = now - alarm.triggerAtMillis
            if (elapsed in 0..maxPastWindowMs && !wasAlarmFired(context, alarm.alarmId, alarm.triggerAtMillis)) {
                BirthdayAlarmReceiver.postMissedAlarmNotification(context, alarm)
                markAlarmFired(context, alarm.alarmId, alarm.triggerAtMillis)
                notifiedCount++
            }

            val nextYearMillis = computeNextYearTrigger(
                birthMonth = alarm.birthMonth,
                birthDay = alarm.birthDay,
                reminderHour = alarm.reminderHour,
                reminderMinute = alarm.reminderMinute,
                scheduleType = alarm.scheduleType,
                fromMillis = now
            )
            if (nextYearMillis != null) {
                val rolled = alarm.copy(triggerAtMillis = nextYearMillis)
                saveAlarm(context, rolled)
                scheduleWithAlarmManager(context, rolled)
            } else {
                removeAlarm(context, alarm.alarmId)
            }
        }
        return notifiedCount
    }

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
        val arr = try {
            JSONArray(raw)
        } catch (_: Exception) {
            return emptyList()
        }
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
                    notes = obj.optString("notes", ""),
                    scheduleType = obj.optString("scheduleType", "on_birthday"),
                    birthMonth = obj.optInt("birthMonth", 0),
                    birthDay = obj.optInt("birthDay", 0),
                    reminderHour = obj.optInt("reminderHour", 9),
                    reminderMinute = obj.optInt("reminderMinute", 0)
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
                put("scheduleType", item.scheduleType)
                put("birthMonth", item.birthMonth)
                put("birthDay", item.birthDay)
                put("reminderHour", item.reminderHour)
                put("reminderMinute", item.reminderMinute)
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
            putExtra("triggerAtMillis", record.triggerAtMillis)
            putExtra("ringtonePath", record.ringtonePath)
            putExtra("ringtoneName", record.ringtoneName)
            putExtra("message", record.message)
            putExtra("photoPath", record.photoPath)
            putExtra("nickname", record.nickname)
            putExtra("birthDate", record.birthDate)
            putExtra("mobileNumber", record.mobileNumber)
            putExtra("notes", record.notes)
            putExtra("scheduleType", record.scheduleType)
            putExtra("birthMonth", record.birthMonth)
            putExtra("birthDay", record.birthDay)
            putExtra("reminderHour", record.reminderHour)
            putExtra("reminderMinute", record.reminderMinute)
        }

        val pendingIntent = PendingIntent.getBroadcast(
            context,
            record.alarmId,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms()
        if (!canExact) {
            alarmManager.setAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                record.triggerAtMillis,
                pendingIntent
            )
            return false
        }

        // Prefer setAlarmClock so Samsung One UI and Android Doze never delay offline alarms
        val showIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
            ?: Intent(context, AlarmActivity::class.java)
        val showPendingIntent = PendingIntent.getActivity(
            context,
            record.alarmId + 300000,
            showIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return try {
            val clockInfo = AlarmManager.AlarmClockInfo(record.triggerAtMillis, showPendingIntent)
            alarmManager.setAlarmClock(clockInfo, pendingIntent)
            true
        } catch (_: Exception) {
            try {
                alarmManager.setExactAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    record.triggerAtMillis,
                    pendingIntent
                )
                true
            } catch (_: Exception) {
                alarmManager.setAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    record.triggerAtMillis,
                    pendingIntent
                )
                false
            }
        }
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
