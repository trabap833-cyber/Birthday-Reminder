package com.abdullahcheema.birthdayreminder

import android.app.Activity
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class AlarmActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            )
        }

        val alarmId = intent.getIntExtra("alarmId", 1)
        val birthdayId = intent.getStringExtra("birthdayId") ?: ""
        val personName = intent.getStringExtra("personName") ?: "Birthday"
        val relationship = intent.getStringExtra("relationship") ?: "Friend"
        val ringtonePath = intent.getStringExtra("ringtonePath") ?: ""
        val ringtoneName = intent.getStringExtra("ringtoneName") ?: "Default Celebration Chime"
        val message = intent.getStringExtra("message") ?: "Birthday Reminder"

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#1E0938"))
            setPadding(64, 96, 64, 96)
        }

        val subtitle = TextView(this).apply {
            text = "BIRTHDAY REMINDER · $relationship"
            setTextColor(Color.parseColor("#F9A8D4"))
            textSize = 13f
            gravity = Gravity.CENTER
        }

        val title = TextView(this).apply {
            text = personName
            setTextColor(Color.WHITE)
            textSize = 32f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(0, 24, 0, 12)
        }

        val msgView = TextView(this).apply {
            text = "$message\nRingtone: $ringtoneName"
            setTextColor(Color.parseColor("#E9D5FF"))
            textSize = 15f
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, 56)
        }

        val snoozeBtn = Button(this).apply {
            text = "Snooze 10 Minutes"
            setBackgroundColor(Color.parseColor("#4C1D95"))
            setTextColor(Color.WHITE)
            setPadding(40, 32, 40, 32)
            setOnClickListener {
                stopServiceAndNotification(alarmId)
                val tenMinLater = System.currentTimeMillis() + 10 * 60 * 1000L
                val snoozeRecord = ScheduledAlarmRecord(
                    alarmId = alarmId + 50000,
                    birthdayId = birthdayId,
                    personName = personName,
                    relationship = relationship,
                    triggerAtMillis = tenMinLater,
                    ringtonePath = ringtonePath,
                    ringtoneName = ringtoneName,
                    message = "Snoozed: $message"
                )
                AlarmStorage.saveAlarm(this@AlarmActivity, snoozeRecord)
                AlarmStorage.scheduleWithAlarmManager(this@AlarmActivity, snoozeRecord)
                finish()
            }
        }

        val stopBtn = Button(this).apply {
            text = "Stop Alarm"
            setBackgroundColor(Color.parseColor("#DB2777"))
            setTextColor(Color.WHITE)
            setPadding(40, 32, 40, 32)
            setOnClickListener {
                stopServiceAndNotification(alarmId)
                finish()
            }
        }

        root.addView(subtitle)
        root.addView(title)
        root.addView(msgView)
        root.addView(snoozeBtn)
        root.addView(stopBtn)
        setContentView(root)
    }

    private fun stopServiceAndNotification(alarmId: Int) {
        val stopIntent = Intent(this, AlarmRingtoneService::class.java).apply {
            action = AlarmRingtoneService.ACTION_STOP
        }
        startService(stopIntent)
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.cancel(alarmId)
    }
}
