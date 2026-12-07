package com.landenclosure.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.landenclosure.app.data.HuaweiWebAuth
import com.landenclosure.app.ui.LandRoot

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        HuaweiWebAuth.deliver(intent?.data)
        setContent {
            LandRoot()
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        HuaweiWebAuth.deliver(intent.data)
    }
}
