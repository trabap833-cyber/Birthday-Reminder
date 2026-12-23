package com.abdullahcheema.birthdayreminder

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import java.io.File

class AlarmRingtoneService : Service() {

    companion object {
        const val ACTION_START = "com.abdullahcheema.birthdayreminder.ACTION_START_ALARM"
        const val ACTION_STOP = "com.abdullahcheema.birthdayreminder.ACTION_STOP_ALARM"
        const val FOREGROUND_NOTIFICATION_ID = 9901
    }

    private var mediaPlayer: MediaPlayer? = null
    private var vibrator: Vibrator? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopAlarmPlayback()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_START -> {
                val alarmId = intent.getIntExtra("alarmId", 1)
                val personName = intent.getStringExtra("personName") ?: "Birthday"
                val ringtonePath = intent.getStringExtra("ringtonePath") ?: ""
                val message = intent.getStringExtra("message") ?: "Birthday Reminder"

                startForegroundNotification(alarmId, personName, message)
                startAudioAndVibration(ringtonePath)
            }
        }
        return START_STICKY
    }

    private fun startForegroundNotification(alarmId: Int, personName: String, message: String) {
        val channelId = BirthdayAlarmReceiver.CHANNEL_ID
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (nm.getNotificationChannel(channelId) == null) {
                nm.createNotificationChannel(
                    NotificationChannel(channelId, "Birthday Exact Alarms", NotificationManager.IMPORTANCE_HIGH)
                )
            }
        }

        val stopIntent = Intent(this, AlarmRingtoneService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPending = PendingIntent.getService(
            this,
            alarmId + 200000,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Birthday Alarm: $personName")
            .setContentText(message)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopPending)
            .build()

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    FOREGROUND_NOTIFICATION_ID,
                    notification,
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                )
            } else {
                startForeground(FOREGROUND_NOTIFICATION_ID, notification)
            }
        } catch (_: Exception) {
            try {
                startForeground(FOREGROUND_NOTIFICATION_ID, notification)
            } catch (_: Exception) {
                // Keep service from crashing if OS temporarily disallows foreground promotion
            }
        }
    }

    private fun startAudioAndVibration(relativeRingtonePath: String) {
        stopAlarmPlayback()

        val defaultUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

        val audioUri: Uri? = if (relativeRingtonePath.isNotEmpty()) {
            val localFile = File(filesDir, relativeRingtonePath)
            if (localFile.exists()) {
                Uri.fromFile(localFile)
            } else {
                defaultUri
            }
        } else {
            defaultUri
        }

        if (audioUri != null) {
            try {
                playUri(audioUri)
            } catch (_: Exception) {
                if (defaultUri != null && defaultUri != audioUri) {
                    try {
                        playUri(defaultUri)
                    } catch (_: Exception) {
                        // Keep vibration active even if audio device is unavailable
                    }
                }
            }
        }

        vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
            vm.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }

        val pattern = longArrayOf(0, 600, 400, 600, 400)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            vibrator?.vibrate(VibrationEffect.createWaveform(pattern, 0))
        } else {
            @Suppress("DEPRECATION")
            vibrator?.vibrate(pattern, 0)
        }
    }

    private fun playUri(uri: Uri) {
        mediaPlayer?.let {
            if (it.isPlaying) it.stop()
            it.release()
        }
        mediaPlayer = MediaPlayer().apply {
            setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            )
            setDataSource(applicationContext, uri)
            isLooping = true
            prepare()
            start()
        }
    }

    private fun stopAlarmPlayback() {
        mediaPlayer?.let {
            if (it.isPlaying) it.stop()
            it.release()
        }
        mediaPlayer = null
        vibrator?.cancel()
        vibrator = null
    }

    override fun onDestroy() {
        stopAlarmPlayback()
        super.onDestroy()
    }
}
