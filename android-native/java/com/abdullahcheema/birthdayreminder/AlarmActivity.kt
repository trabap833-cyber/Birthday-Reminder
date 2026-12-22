package com.abdullahcheema.birthdayreminder

import android.app.Activity
import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.io.File

class AlarmActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
            val km = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
            km.requestDismissKeyguard(this, null)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            )
        }

        renderAlarmUi(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        renderAlarmUi(intent)
    }

    private fun renderAlarmUi(currentIntent: Intent) {
        val alarmId = currentIntent.getIntExtra("alarmId", 1)
        val birthdayId = currentIntent.getStringExtra("birthdayId") ?: ""
        val personName = currentIntent.getStringExtra("personName") ?: "Birthday"
        val relationship = currentIntent.getStringExtra("relationship") ?: "Friend"
        val ringtonePath = currentIntent.getStringExtra("ringtonePath") ?: ""
        val ringtoneName = currentIntent.getStringExtra("ringtoneName") ?: "Default Celebration Chime"
        val message = currentIntent.getStringExtra("message") ?: "Birthday Reminder"
        val photoPath = currentIntent.getStringExtra("photoPath") ?: ""
        val nickname = currentIntent.getStringExtra("nickname") ?: ""
        val birthDate = currentIntent.getStringExtra("birthDate") ?: ""
        val mobileNumber = currentIntent.getStringExtra("mobileNumber") ?: ""
        val notes = currentIntent.getStringExtra("notes") ?: ""

        val density = resources.displayMetrics.density
        fun dp(v: Int): Int = (v * density).toInt()

        val scroll = ScrollView(this).apply {
            isFillViewport = true
            setBackgroundColor(Color.parseColor("#1E0938"))
        }

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(24), dp(48), dp(24), dp(40))
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(24), dp(28), dp(24), dp(28))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#2B114D"))
                cornerRadius = dp(28).toFloat()
                setStroke(dp(1), Color.parseColor("#6D28D9"))
            }
        }

        val subtitle = TextView(this).apply {
            text = "BIRTHDAY REMINDER · ${relationship.uppercase()}"
            setTextColor(Color.parseColor("#F9A8D4"))
            textSize = 12f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
        }
        card.addView(subtitle)

        // Birthday Person Photo (or circular initials fallback)
        val avatarSize = dp(136)
        val avatarLp = LinearLayout.LayoutParams(avatarSize, avatarSize).apply {
            topMargin = dp(20)
            bottomMargin = dp(16)
        }
        val photoBitmap = loadCircularPhoto(photoPath, avatarSize)
        if (photoBitmap != null) {
            val imageView = ImageView(this).apply {
                layoutParams = avatarLp
                scaleType = ImageView.ScaleType.CENTER_CROP
                setImageBitmap(photoBitmap)
            }
            card.addView(imageView)
        } else {
            val initials = personName
                .trim()
                .split(Regex("\\s+"))
                .take(2)
                .mapNotNull { it.firstOrNull()?.uppercaseChar() }
                .joinToString("")
                .ifEmpty { "B" }
            val fallback = TextView(this).apply {
                layoutParams = avatarLp
                text = initials
                textSize = 42f
                setTextColor(Color.WHITE)
                setTypeface(null, Typeface.BOLD)
                gravity = Gravity.CENTER
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(Color.parseColor("#7C3AED"))
                    setStroke(dp(3), Color.parseColor("#F472B6"))
                }
            }
            card.addView(fallback)
        }

        val title = TextView(this).apply {
            text = personName
            setTextColor(Color.WHITE)
            textSize = 28f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
        }
        card.addView(title)

        if (nickname.isNotEmpty()) {
            val nickView = TextView(this).apply {
                text = "\"$nickname\""
                setTextColor(Color.parseColor("#FBCFE8"))
                textSize = 15f
                gravity = Gravity.CENTER
                setPadding(0, dp(4), 0, 0)
            }
            card.addView(nickView)
        }

        val msgView = TextView(this).apply {
            text = message
            setTextColor(Color.parseColor("#F3E8FF"))
            textSize = 16f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(0, dp(12), 0, dp(8))
        }
        card.addView(msgView)

        // Info Box: Birthday Date, Phone, Notes
        if (birthDate.isNotEmpty() || mobileNumber.isNotEmpty() || notes.isNotEmpty()) {
            val infoBox = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    topMargin = dp(12)
                }
                setPadding(dp(16), dp(14), dp(16), dp(14))
                background = GradientDrawable().apply {
                    setColor(Color.parseColor("#1D0A36"))
                    cornerRadius = dp(16).toFloat()
                    setStroke(dp(1), Color.parseColor("#4C1D95"))
                }
            }

            if (birthDate.isNotEmpty()) {
                infoBox.addView(makeInfoLine("Birthday Date", birthDate, dp(6)))
            }
            if (mobileNumber.isNotEmpty()) {
                infoBox.addView(makeInfoLine("Mobile", mobileNumber, dp(6)))
            }
            if (notes.isNotEmpty()) {
                infoBox.addView(makeInfoLine("Notes", notes, 0))
            }

            card.addView(infoBox)
        }

        // Playing Ringtone Label
        val ringtoneView = TextView(this).apply {
            text = "Ringtone: $ringtoneName"
            setTextColor(Color.parseColor("#DDD6FE"))
            textSize = 12f
            gravity = Gravity.CENTER
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = dp(14)
                bottomMargin = dp(20)
            }
            setPadding(dp(14), dp(8), dp(14), dp(8))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#1A0730"))
                cornerRadius = dp(12).toFloat()
            }
        }
        card.addView(ringtoneView)

        if (mobileNumber.isNotEmpty()) {
            val callBtn = Button(this).apply {
                text = "Call $personName"
                isAllCaps = false
                setTextColor(Color.WHITE)
                textSize = 14f
                setTypeface(null, Typeface.BOLD)
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    dp(48)
                ).apply {
                    bottomMargin = dp(10)
                }
                background = GradientDrawable().apply {
                    setColor(Color.parseColor("#059669"))
                    cornerRadius = dp(14).toFloat()
                }
                setOnClickListener {
                    val dialIntent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$mobileNumber")).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    startActivity(dialIntent)
                }
            }
            card.addView(callBtn)
        }

        val snoozeBtn = Button(this).apply {
            text = "Snooze 10 Minutes"
            isAllCaps = false
            setTextColor(Color.WHITE)
            textSize = 15f
            setTypeface(null, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(50)
            ).apply {
                bottomMargin = dp(10)
            }
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#4C1D95"))
                cornerRadius = dp(14).toFloat()
            }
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
                    message = "Snoozed: $message",
                    photoPath = photoPath,
                    nickname = nickname,
                    birthDate = birthDate,
                    mobileNumber = mobileNumber,
                    notes = notes,
                    scheduleType = "snooze"
                )
                AlarmStorage.saveAlarm(this@AlarmActivity, snoozeRecord)
                AlarmStorage.scheduleWithAlarmManager(this@AlarmActivity, snoozeRecord)
                finish()
            }
        }
        card.addView(snoozeBtn)

        val stopBtn = Button(this).apply {
            text = "Stop Alarm"
            isAllCaps = false
            setTextColor(Color.WHITE)
            textSize = 15f
            setTypeface(null, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(52)
            )
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#DB2777"))
                cornerRadius = dp(14).toFloat()
            }
            setOnClickListener {
                stopServiceAndNotification(alarmId)
                finish()
            }
        }
        card.addView(stopBtn)

        container.addView(
            card,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        )
        scroll.addView(container)
        setContentView(scroll)
    }

    private fun makeInfoLine(label: String, value: String, bottomPad: Int): TextView {
        return TextView(this).apply {
            text = "$label: $value"
            setTextColor(Color.parseColor("#F3E8FF"))
            textSize = 14f
            setPadding(0, 0, 0, bottomPad)
        }
    }

    private fun loadCircularPhoto(relativePath: String, targetSize: Int): Bitmap? {
        if (relativePath.isEmpty()) return null
        return try {
            val file = File(filesDir, relativePath)
            if (!file.exists()) return null
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(file.absolutePath, bounds)
            var sample = 1
            while (bounds.outWidth / sample > targetSize * 2 || bounds.outHeight / sample > targetSize * 2) {
                sample *= 2
            }
            val raw = BitmapFactory.decodeFile(
                file.absolutePath,
                BitmapFactory.Options().apply { inSampleSize = sample }
            ) ?: return null

            val minDim = minOf(raw.width, raw.height)
            val cropX = (raw.width - minDim) / 2
            val cropY = (raw.height - minDim) / 2
            val square = Bitmap.createBitmap(raw, cropX, cropY, minDim, minDim)
            val output = Bitmap.createBitmap(targetSize, targetSize, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(output)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG)
            val radius = targetSize / 2f
            canvas.drawCircle(radius, radius, radius, paint)
            paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
            canvas.drawBitmap(square, Rect(0, 0, minDim, minDim), Rect(0, 0, targetSize, targetSize), paint)
            output
        } catch (_: Exception) {
            null
        }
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
