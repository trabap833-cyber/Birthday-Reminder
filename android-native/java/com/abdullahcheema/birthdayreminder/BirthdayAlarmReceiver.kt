package com.abdullahcheema.birthdayreminder

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

class BirthdayAlarmReceiver : BroadcastReceiver() {

    companion object {
        const val CHANNEL_ID = "birthday_alarm_channel_high"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        val wakeLock = pm.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "BirthdayReminder::AlarmWakeLock"
        )
        wakeLock.acquire(15_000L)

        try {
            val alarmId = intent.getIntExtra("alarmId", 1)
            val birthdayId = intent.getStringExtra("birthdayId") ?: ""
            val personName = intent.getStringExtra("personName") ?: "Birthday"
            val relationship = intent.getStringExtra("relationship") ?: "Friend"
            val ringtonePath = intent.getStringExtra("ringtonePath") ?: ""
            val ringtoneName = intent.getStringExtra("ringtoneName") ?: "Default Celebration Chime"
            val message = intent.getStringExtra("message") ?: "Birthday Reminder"

            // Remove triggered one-shot entry (upcoming year will be rescheduled on next sync/boot)
            AlarmStorage.removeAlarm(context, alarmId)

            // 1. Start Foreground Service to play individual custom ringtone offline
            val serviceIntent = Intent(context, AlarmRingtoneService::class.java).apply {
                action = AlarmRingtoneService.ACTION_START
                putExtra("alarmId", alarmId)
                putExtra("birthdayId", birthdayId)
                putExtra("personName", personName)
                putExtra("relationship", relationship)
                putExtra("ringtonePath", ringtonePath)
                putExtra("ringtoneName", ringtoneName)
                putExtra("message", message)
            }
            ContextCompat.startForegroundService(context, serviceIntent)

            // 2. Post Full-Screen Intent Notification for locked screen wake-up
            ensureNotificationChannel(context)
            val fullScreenIntent = Intent(context, AlarmActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra("alarmId", alarmId)
                putExtra("birthdayId", birthdayId)
                putExtra("personName", personName)
                putExtra("relationship", relationship)
                putExtra("ringtonePath", ringtonePath)
                putExtra("ringtoneName", ringtoneName)
                putExtra("message", message)
            }
            val fullScreenPendingIntent = PendingIntent.getActivity(
                context,
                alarmId,
                fullScreenIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val stopIntent = Intent(context, AlarmRingtoneService::class.java).apply {
                action = AlarmRingtoneService.ACTION_STOP
            }
            val stopPendingIntent = PendingIntent.getService(
                context,
                alarmId + 100000,
                stopIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val notification = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("Birthday: $personName")
                .setContentText("$message ($relationship)")
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setFullScreenIntent(fullScreenPendingIntent, true)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop Alarm", stopPendingIntent)
                .build()

            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(alarmId, notification)
        } finally {
            if (wakeLock.isHeld) wakeLock.release()
        }
    }

    private fun ensureNotificationChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Birthday Exact Alarms",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Offline exact alarms with per-person custom ringtones"
                enableVibration(true)
                lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
            }
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }
}
