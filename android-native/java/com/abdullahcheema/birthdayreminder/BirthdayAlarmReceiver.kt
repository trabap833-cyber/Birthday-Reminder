package com.abdullahcheema.birthdayreminder

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.io.File

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class BirthdayAlarmReceiver : BroadcastReceiver() {

    companion object {
        const val CHANNEL_ID = "birthday_alarm_channel_high"
        const val MISSED_CHANNEL_ID = "birthday_missed_alerts_channel"

        fun ensureNotificationChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                val alarmChannel = NotificationChannel(
                    CHANNEL_ID,
                    "Birthday Exact Alarms",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "Full-screen exact alarms with per-person photos and custom ringtones"
                    enableVibration(true)
                    lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
                }
                nm.createNotificationChannel(alarmChannel)

                val missedChannel = NotificationChannel(
                    MISSED_CHANNEL_ID,
                    "Missed & Synced Birthday Alerts",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "Notifications shown when a scheduled birthday alarm was missed while offline or powered off"
                    enableVibration(true)
                    lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
                }
                nm.createNotificationChannel(missedChannel)
            }
        }

        fun loadScaledPhoto(context: Context, relativePath: String, maxSize: Int): Bitmap? {
            if (relativePath.isEmpty()) return null
            return try {
                val file = File(context.filesDir, relativePath)
                if (!file.exists()) return null
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeFile(file.absolutePath, bounds)
                var sample = 1
                while (bounds.outWidth / sample > maxSize || bounds.outHeight / sample > maxSize) {
                    sample *= 2
                }
                val opts = BitmapFactory.Options().apply { inSampleSize = sample }
                BitmapFactory.decodeFile(file.absolutePath, opts)
            } catch (_: Exception) {
                null
            }
        }

        fun postMissedAlarmNotification(context: Context, record: ScheduledAlarmRecord) {
            val formattedTime = try {
                SimpleDateFormat("h:mm a, MMM d", Locale.getDefault())
                    .format(Date(record.triggerAtMillis))
            } catch (_: Exception) {
                "earlier today"
            }
            val title = "Missed Birthday Alarm: ${record.personName}"
            val body = "Was scheduled for $formattedTime · ${record.message}"
            postStandardNotification(
                context = context,
                notificationId = record.alarmId + 400000,
                title = title,
                body = body,
                photoPath = record.photoPath
            )
        }

        fun postStandardNotification(
            context: Context,
            notificationId: Int,
            title: String,
            body: String,
            photoPath: String = ""
        ) {
            try {
                ensureNotificationChannel(context)
                val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP or
                        Intent.FLAG_ACTIVITY_SINGLE_TOP
                }
                val contentPendingIntent = if (launchIntent != null) {
                    PendingIntent.getActivity(
                        context,
                        notificationId,
                        launchIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                    )
                } else {
                    null
                }

                val builder = NotificationCompat.Builder(context, MISSED_CHANNEL_ID)
                    .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setCategory(NotificationCompat.CATEGORY_REMINDER)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setAutoCancel(true)
                    .setDefaults(NotificationCompat.DEFAULT_ALL)

                if (contentPendingIntent != null) {
                    builder.setContentIntent(contentPendingIntent)
                }

                val photoBitmap = loadScaledPhoto(context, photoPath, 512)
                if (photoBitmap != null) {
                    builder.setLargeIcon(photoBitmap)
                    builder.setStyle(
                        NotificationCompat.BigPictureStyle()
                            .bigPicture(photoBitmap)
                            .bigLargeIcon(null as Bitmap?)
                            .setSummaryText(body)
                    )
                }

                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                nm.notify(notificationId, builder.build())
            } catch (_: Exception) {
                // Swallow OEM notification edge cases so callers never crash
            }
        }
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
            val scheduledTriggerAt = intent.getLongExtra("triggerAtMillis", System.currentTimeMillis())
            val ringtonePath = intent.getStringExtra("ringtonePath") ?: ""
            val ringtoneName = intent.getStringExtra("ringtoneName") ?: "Default Celebration Chime"
            val message = intent.getStringExtra("message") ?: "Birthday Reminder"
            val photoPath = intent.getStringExtra("photoPath") ?: ""
            val nickname = intent.getStringExtra("nickname") ?: ""
            val birthDate = intent.getStringExtra("birthDate") ?: ""
            val mobileNumber = intent.getStringExtra("mobileNumber") ?: ""
            val notes = intent.getStringExtra("notes") ?: ""
            val scheduleType = intent.getStringExtra("scheduleType") ?: "on_birthday"
            val birthMonth = intent.getIntExtra("birthMonth", 0)
            val birthDay = intent.getIntExtra("birthDay", 0)
            val reminderHour = intent.getIntExtra("reminderHour", 9)
            val reminderMinute = intent.getIntExtra("reminderMinute", 0)

            // Mark this exact trigger as fired so reconnect/boot checks don't report it as missed
            AlarmStorage.markAlarmFired(context, alarmId, scheduledTriggerAt)

            // Remove triggered entry, then automatically roll over recurring birthday alarms to next year
            AlarmStorage.removeAlarm(context, alarmId)
            val nextYearMillis = AlarmStorage.computeNextYearTrigger(
                birthMonth = birthMonth,
                birthDay = birthDay,
                reminderHour = reminderHour,
                reminderMinute = reminderMinute,
                scheduleType = scheduleType,
                fromMillis = System.currentTimeMillis()
            )
            if (nextYearMillis != null) {
                val nextYearRecord = ScheduledAlarmRecord(
                    alarmId = alarmId,
                    birthdayId = birthdayId,
                    personName = personName,
                    relationship = relationship,
                    triggerAtMillis = nextYearMillis,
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
                AlarmStorage.saveAlarm(context, nextYearRecord)
                AlarmStorage.scheduleWithAlarmManager(context, nextYearRecord)
            }

            // 1. Start Foreground Service to play individual custom ringtone (never block notification if OS rejects it)
            try {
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
            } catch (_: Exception) {
                // Notification + AlarmActivity still fire below
            }

            // 2. Prepare full-screen AlarmActivity Intent with photo & all saved details
            val fullScreenIntent = Intent(context, AlarmActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra("alarmId", alarmId)
                putExtra("birthdayId", birthdayId)
                putExtra("personName", personName)
                putExtra("relationship", relationship)
                putExtra("ringtonePath", ringtonePath)
                putExtra("ringtoneName", ringtoneName)
                putExtra("message", message)
                putExtra("photoPath", photoPath)
                putExtra("nickname", nickname)
                putExtra("birthDate", birthDate)
                putExtra("mobileNumber", mobileNumber)
                putExtra("notes", notes)
            }
            val fullScreenPendingIntent = PendingIntent.getActivity(
                context,
                alarmId,
                fullScreenIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            // 3. Post Full-Screen Intent Notification (handles lockscreen wake-up & fallback)
            ensureNotificationChannel(context)
            val stopIntent = Intent(context, AlarmRingtoneService::class.java).apply {
                action = AlarmRingtoneService.ACTION_STOP
            }
            val stopPendingIntent = PendingIntent.getService(
                context,
                alarmId + 100000,
                stopIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val photoBitmap = loadScaledPhoto(context, photoPath, 512)
            val detailParts = mutableListOf<String>()
            if (nickname.isNotEmpty()) detailParts.add("\"$nickname\"")
            if (birthDate.isNotEmpty()) detailParts.add(birthDate)
            detailParts.add(relationship)
            val summaryText = "$message · ${detailParts.joinToString(" · ")}"

            val builder = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("Birthday: $personName")
                .setContentText(summaryText)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setContentIntent(fullScreenPendingIntent)
                .setFullScreenIntent(fullScreenPendingIntent, true)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop Alarm", stopPendingIntent)

            if (photoBitmap != null) {
                builder.setLargeIcon(photoBitmap)
                builder.setStyle(
                    NotificationCompat.BigPictureStyle()
                        .bigPicture(photoBitmap)
                        .bigLargeIcon(null as Bitmap?)
                        .setSummaryText(if (notes.isNotEmpty()) "$summaryText\n$notes" else summaryText)
                )
            } else if (notes.isNotEmpty()) {
                builder.setStyle(NotificationCompat.BigTextStyle().bigText("$summaryText\n$notes"))
            }

            try {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                nm.notify(alarmId, builder.build())
            } catch (_: Exception) {
                // Continue to attempt full-screen Activity below
            }

            // 4. Pop up immediately over other apps when "Display over other apps" permission is granted
            val canOverlay = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context)
            if (canOverlay) {
                try {
                    context.startActivity(fullScreenIntent)
                } catch (_: Exception) {
                    // Notification fullScreenIntent remains active as safe fallback
                }
            }
        } finally {
            if (wakeLock.isHeld) wakeLock.release()
        }
    }
}
