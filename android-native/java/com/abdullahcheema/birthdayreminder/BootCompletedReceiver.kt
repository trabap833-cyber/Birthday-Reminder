package com.abdullahcheema.birthdayreminder

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootCompletedReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        val supported = setOf(
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_LOCKED_BOOT_COMPLETED,
            Intent.ACTION_MY_PACKAGE_REPLACED,
            Intent.ACTION_TIMEZONE_CHANGED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_DATE_CHANGED
        )
        if (!supported.contains(action)) return

        val now = System.currentTimeMillis()
        val savedAlarms = AlarmStorage.getAllAlarms(context)
        for (alarm in savedAlarms) {
            if (alarm.triggerAtMillis > now) {
                AlarmStorage.scheduleWithAlarmManager(context, alarm)
            } else {
                val nextYearMillis = AlarmStorage.computeNextYearTrigger(
                    birthMonth = alarm.birthMonth,
                    birthDay = alarm.birthDay,
                    reminderHour = alarm.reminderHour,
                    reminderMinute = alarm.reminderMinute,
                    scheduleType = alarm.scheduleType,
                    fromMillis = now
                )
                if (nextYearMillis != null) {
                    val rolled = alarm.copy(triggerAtMillis = nextYearMillis)
                    AlarmStorage.saveAlarm(context, rolled)
                    AlarmStorage.scheduleWithAlarmManager(context, rolled)
                } else {
                    AlarmStorage.removeAlarm(context, alarm.alarmId)
                }
            }
        }
    }
}
