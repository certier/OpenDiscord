package com.certier.opendiscord

import android.os.Bundle
import android.content.Intent
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.CleaningServices
import androidx.compose.material.icons.filled.Dashboard
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.LocalContext
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.lifecycle.lifecycleScope
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL

private val Ink = Color(0xFF0B0D12)
private val Panel = Color(0xFF151923)
private val Accent = Color(0xFF8B7CFF)
private val Muted = Color(0xFF9AA3B2)

object DiscordOAuthSession { var token by mutableStateOf<String?>(null) }

private object SecureStore {
    private fun preferences(context: android.content.Context) = EncryptedSharedPreferences.create(
        context.applicationContext,
        "opendiscord_secure",
        MasterKey.Builder(context.applicationContext).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )
    fun get(context: android.content.Context, key: String): String? = runCatching { preferences(context).getString(key, null) }.getOrNull()
    fun put(context: android.content.Context, key: String, value: String?) {
        runCatching { preferences(context).edit().putString(key, value).apply() }
    }
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val oauthToken = intent?.data?.getQueryParameter("session")
        DiscordOAuthSession.token = oauthToken ?: SecureStore.get(this, "oauth_session")
        if (oauthToken != null) SecureStore.put(this, "oauth_session", oauthToken)
        setContent {
            MaterialTheme(
                colorScheme = darkColorScheme(
                    primary = Accent,
                    background = Ink,
                    surface = Panel,
                    onBackground = Color(0xFFF4F5FA),
                    onSurface = Color(0xFFF4F5FA)
                )
            ) {
                OpenDiscordApp()
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        DiscordOAuthSession.token = intent.data?.getQueryParameter("session")
        SecureStore.put(this, "oauth_session", DiscordOAuthSession.token)
    }
}

private data class Destination(val label: String, val icon: androidx.compose.ui.graphics.vector.ImageVector)
private data class ApprovalItem(val id: String, val action: String, val guildId: String, val name: String)

@Composable
private fun OpenDiscordApp() {
    val destinations = listOf(
        Destination("Home", Icons.Default.Dashboard),
        Destination("Servers", Icons.Default.Groups),
        Destination("Cleaner", Icons.Default.CleaningServices),
        Destination("Activity", Icons.Default.History),
        Destination("Agent", Icons.Default.AutoAwesome)
    )
    var selected by remember { mutableIntStateOf(0) }

    Scaffold(
        containerColor = Ink,
        bottomBar = {
            NavigationBar(containerColor = Panel) {
                destinations.forEachIndexed { index, destination ->
                    NavigationBarItem(
                        selected = selected == index,
                        onClick = { selected = index },
                        icon = { Icon(destination.icon, contentDescription = destination.label) },
                        label = { Text(destination.label) }
                    )
                }
            }
        }
    ) { padding ->
        when (selected) {
            0 -> HomeScreen(Modifier.padding(padding))
            1 -> ServersScreen()
            2 -> CleanerScreen()
            3 -> ActivityScreen()
            else -> AgentScreen()
        }
    }
}

@Composable
private fun HomeScreen(modifier: Modifier = Modifier) {
    LazyColumn(
        modifier = modifier.fillMaxSize().background(Ink),
        contentPadding = PaddingValues(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Text("OPENDISCORD", style = MaterialTheme.typography.labelLarge, color = Accent, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            Text("Your server.\nUnder control.", style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            Text("AI-assisted Discord administration, with you in control.", color = Muted)
        }
        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = Panel),
                shape = RoundedCornerShape(22.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.AutoAwesome, contentDescription = null, tint = Accent)
                        Text("  AI SERVER MANAGER", color = Accent, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                    }
                    Text("What should we improve?", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                    Text("Ask for a server audit, a complete channel layout, role cleanup, or a permission review.", color = Muted)
                    Surface(color = Color(0xFF25243A), shape = RoundedCornerShape(14.dp)) {
                        Text("Connect your bot to get started", Modifier.fillMaxWidth().padding(14.dp), color = Color(0xFFDCD8FF))
                    }
                }
            }
        }
        item {
            Text("CONTROL CENTER", color = Muted, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                MetricCard("Servers", "—", Modifier.weight(1f))
                MetricCard("Issues found", "—", Modifier.weight(1f))
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                MetricCard("Pending plans", "0", Modifier.weight(1f))
                MetricCard("Actions today", "0", Modifier.weight(1f))
            }
        }
        item {
            Text("SAFE BY DESIGN", color = Accent, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
            Text("OpenDiscord previews changes before applying them. Destructive actions require your approval, and bot permissions are checked before execution.", color = Muted)
        }
    }
}

@Composable
private fun MetricCard(title: String, value: String, modifier: Modifier = Modifier) {
    Card(modifier = modifier, colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(18.dp)) {
        Column(Modifier.padding(16.dp)) {
            Text(value, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(4.dp))
            Text(title, color = Muted, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun PlaceholderScreen(title: String, description: String) {
    Column(
        Modifier.fillMaxSize().background(Ink).padding(24.dp),
        verticalArrangement = Arrangement.Center
    ) {
        Text(title, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(10.dp))
        Text(description, color = Muted)
    }
}

private data class ServerItem(val id: String, val name: String, val members: Int, val channels: Int, val roles: Int)

@Composable
private fun ServersScreen() {
    val context = LocalContext.current
    var apiUrl by rememberSaveable { mutableStateOf(SecureStore.get(context, "backend_url") ?: "http://10.0.2.2:8787") }
    var apiKey by rememberSaveable { mutableStateOf(SecureStore.get(context, "backend_api_key") ?: "") }
    var servers by remember { mutableStateOf<List<ServerItem>>(emptyList()) }
    var selected by remember { mutableStateOf<ServerItem?>(null) }
    var structure by remember { mutableStateOf("") }
    var newChannelName by rememberSaveable { mutableStateOf("") }
    var newRoleName by rememberSaveable { mutableStateOf("") }
    var status by remember { mutableStateOf("Sign in with Discord, then connect your bot backend.") }
    var identity by remember { mutableStateOf("") }
    var myGuilds by remember { mutableStateOf<List<String>>(emptyList()) }
    var busy by remember { mutableStateOf(false) }

    fun request(path: String, method: String = "GET", payload: JSONObject? = null, confirm: Boolean = false, done: (String) -> Unit) {
        if (busy) return
        busy = true
        status = "Connecting…"
        (context as? ComponentActivity)?.lifecycleScope?.launch {
            val result = withContext(Dispatchers.IO) {
                try {
                    val base = apiUrl.trim().trimEnd('/')
                    require(base.startsWith("https://") || base.startsWith("http://")) { "Backend URL must start with http:// or https://" }
                    val connection = (URL(base + path).openConnection() as HttpURLConnection).apply {
                        requestMethod = method
                        connectTimeout = 10000
                        readTimeout = 15000
                        val credential = if (path.startsWith("/v1/me")) DiscordOAuthSession.token.orEmpty() else apiKey.trim()
                        setRequestProperty("Authorization", "Bearer $credential")
                        setRequestProperty("Accept", "application/json")
                        if (payload != null) {
                            doOutput = true
                            setRequestProperty("Content-Type", "application/json")
                            outputStream.use { it.write(payload.toString().toByteArray()) }
                        }
                        if (confirm) setRequestProperty("X-OpenDiscord-Confirm", "DELETE")
                    }
                    val code = connection.responseCode
                    val stream = if (code in 200..299) connection.inputStream else connection.errorStream
                    val text = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
                    connection.disconnect()
                    if (code !in 200..299) throw IllegalStateException("HTTP $code: ${JSONObject(text).optString("error", text)}")
                    text
                } catch (e: Exception) { "ERROR: ${e.message ?: "Connection failed"}" }
            }
            busy = false
            if (result.startsWith("ERROR:")) status = result.removePrefix("ERROR: ").also { done("") }
            else { status = "Connected"; done(result) }
        }
    }

    Column(Modifier.fillMaxSize().background(Ink).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("SERVER WORKSPACE", color = Accent, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
        Text("Connect your bot", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        OutlinedTextField(value = apiUrl, onValueChange = { apiUrl = it; SecureStore.put(context, "backend_url", it) }, label = { Text("Backend URL") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = apiKey, onValueChange = { apiKey = it; SecureStore.put(context, "backend_api_key", it) }, label = { Text("Backend API key") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        Button(onClick = {
            try {
                val loginUrl = apiUrl.trim().trimEnd('/') + "/auth/discord"
                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(loginUrl)))
            } catch (e: Exception) { status = "Could not open Discord login: ${e.message}" }
        }, modifier = Modifier.fillMaxWidth()) { Text(if (DiscordOAuthSession.token == null) "Sign in with your Discord account" else "Discord account connected") }
        if (DiscordOAuthSession.token != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Discord OAuth connected", color = Accent, modifier = Modifier.weight(1f))
                Button(onClick = {
                    DiscordOAuthSession.token = null
                    SecureStore.put(context, "oauth_session", null)
                    identity = ""
                    myGuilds = emptyList()
                    status = "Signed out of Discord."
                }) { Text("Sign out") }
            }
            Button(onClick = {
                request("/v1/me") { raw ->
                    try {
                        val user = JSONObject(raw).getJSONObject("user")
                        identity = "${user.optString("username")}  •  ID ${user.optString("id")}"
                        status = "Discord OAuth session active."
                    } catch (e: Exception) { status = "Could not read Discord profile: ${e.message}" }
                }
            }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text("Verify signed-in account") }
            Button(onClick = {
                request("/v1/me/guilds") { raw ->
                    try {
                        val array = JSONObject(raw).optJSONArray("guilds") ?: JSONArray()
                        myGuilds = (0 until array.length()).map { i -> array.getJSONObject(i).optString("name") }
                        status = "Discord account can see ${myGuilds.size} guild(s)."
                    } catch (e: Exception) { status = "Could not load your guild list: ${e.message}" }
                }
            }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text("Load guilds from my Discord account") }
            if (identity.isNotBlank()) Text("Signed in: $identity", color = Accent)
            myGuilds.forEach { Text("• $it", color = Muted) }
        }
        Button(onClick = {
            if (apiKey.length < 32) { status = "API key must be at least 32 characters." }
            else request("/v1/guilds") { raw ->
                try {
                    val array = JSONObject(raw).optJSONArray("guilds") ?: JSONArray()
                    servers = (0 until array.length()).map { i ->
                        val g = array.getJSONObject(i)
                        ServerItem(g.optString("id"), g.optString("name"), g.optInt("memberCount"), 0, 0)
                    }
                    selected = null; structure = ""
                    status = "Loaded ${servers.size} server(s)."
                } catch (e: Exception) { status = "Invalid server response: ${e.message}" }
            }
        }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text(if (busy) "Connecting…" else "Connect & load servers") }
        if (busy) CircularProgressIndicator()
        Text(status, color = Muted, style = MaterialTheme.typography.bodySmall)
        HorizontalDivider(color = Color(0xFF303542))
        if (selected == null) {
            Text("BOT-CONNECTED SERVERS", color = Muted, style = MaterialTheme.typography.labelLarge)
            if (servers.isEmpty()) Text("No servers loaded. The bot must be installed in at least one server.", color = Muted)
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(servers.size) { i ->
                    val g = servers[i]
                    Card(colors = CardDefaults.cardColors(containerColor = Panel), modifier = Modifier.fillMaxWidth(), onClick = {
                        selected = g
                        request("/v1/guilds/${g.id}/structure") { raw -> structure = raw }
                    }) {
                        Column(Modifier.padding(16.dp)) {
                            Text(g.name, fontWeight = FontWeight.SemiBold)
                            Text("${g.members} members • Tap to inspect channels and roles", color = Muted, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        } else {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(selected!!.name, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                Button(onClick = { selected = null; structure = "" }) { Text("Back") }
            }
            if (structure.isBlank()) Text("Loading server structure…", color = Muted)
            else {
                val data = runCatching { JSONObject(structure) }.getOrNull()
                val channels = data?.optJSONArray("channels") ?: JSONArray()
                val roles = data?.optJSONArray("roles") ?: JSONArray()
                Text("CHANNELS • ${channels.length()}", color = Accent, style = MaterialTheme.typography.labelLarge)
                LazyColumn(Modifier.height(150.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    items(channels.length()) { i ->
                        val item = channels.optJSONObject(i)
                        Text("# ${item?.optString("name").orEmpty()}", color = Color(0xFFE1E4ED), style = MaterialTheme.typography.bodySmall)
                    }
                }
                Text("ROLES • ${roles.length()}", color = Accent, style = MaterialTheme.typography.labelLarge)
                LazyColumn(Modifier.height(100.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    items(roles.length()) { i ->
                        val item = roles.optJSONObject(i)
                        Text("@ ${item?.optString("name").orEmpty()}", color = Color(0xFFE1E4ED), style = MaterialTheme.typography.bodySmall)
                    }
                }
                HorizontalDivider(color = Color(0xFF303542))
                OutlinedTextField(value = newChannelName, onValueChange = { newChannelName = it }, label = { Text("New text channel name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Button(onClick = {
                    val name = newChannelName.trim()
                    if (name.isNotBlank()) request("/v1/guilds/${selected!!.id}/channels", "POST", JSONObject().put("name", name).put("kind", "text")) {
                        newChannelName = ""
                        request("/v1/guilds/${selected!!.id}/structure") { structure = it }
                        status = "Created channel #$name"
                    }
                }, enabled = !busy && newChannelName.isNotBlank(), modifier = Modifier.fillMaxWidth()) { Text("Create text channel") }
                OutlinedTextField(value = newRoleName, onValueChange = { newRoleName = it }, label = { Text("New role name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Button(onClick = {
                    val name = newRoleName.trim()
                    if (name.isNotBlank()) request("/v1/guilds/${selected!!.id}/roles", "POST", JSONObject().put("name", name)) {
                        newRoleName = ""
                        request("/v1/guilds/${selected!!.id}/structure") { structure = it }
                        status = "Created role $name"
                    }
                }, enabled = !busy && newRoleName.isNotBlank(), modifier = Modifier.fillMaxWidth()) { Text("Create role") }
            }
        }
    }
}

private suspend fun backendGet(base: String, key: String, path: String): String = withContext(Dispatchers.IO) {
    val connection = (URL(base.trim().trimEnd('/') + path).openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = 10000
        readTimeout = 20000
        setRequestProperty("Authorization", "Bearer " + key.trim())
        setRequestProperty("Accept", "application/json")
    }
    try {
        val code = connection.responseCode
        val stream = if (code in 200..299) connection.inputStream else connection.errorStream
        val text = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
        if (code !in 200..299) throw IllegalStateException("HTTP " + code + ": " + runCatching { JSONObject(text).optString("error", text) }.getOrDefault(text))
        text
    } finally { connection.disconnect() }
}
@Composable
private fun ActivityScreen() {
    val context = LocalContext.current
    val backend = SecureStore.get(context, "backend_url") ?: "http://10.0.2.2:8787"
    val key = SecureStore.get(context, "backend_api_key").orEmpty()
    var events by remember { mutableStateOf<List<String>>(emptyList()) }
    var status by remember { mutableStateOf("Load the latest recorded server changes.") }
    var busy by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().background(Ink).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("ACTIVITY", color = Accent, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
        Text("Server history", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Button(onClick = {
            if (key.length < 32) status = "Connect your backend and enter its API key in Servers first."
            else {
                busy = true
                (context as? ComponentActivity)?.lifecycleScope?.launch {
                    try {
                        val raw = backendGet(backend, key, "/v1/audit")
                        val array = JSONObject(raw).optJSONArray("events") ?: JSONArray()
                        events = (0 until array.length()).map { i ->
                            val item = array.getJSONObject(i)
                            item.optString("at") + "  •  " + item.optString("action") + "  •  " + item.optString("target") + "  •  guild " + item.optString("guildId")
                        }
                        status = "Loaded " + events.size + " recent event(s)."
                    } catch (e: Exception) { status = e.message ?: "Could not load activity." }
                    finally { busy = false }
                }
            }
        }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text(if (busy) "Loading…" else "Refresh activity") }
        Text(status, color = Muted, style = MaterialTheme.typography.bodySmall)
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(events.size) { i ->
                Card(colors = CardDefaults.cardColors(containerColor = Panel), modifier = Modifier.fillMaxWidth()) {
                    Text(events[i], color = Color(0xFFE1E4ED), style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(12.dp))
                }
            }
        }
    }
}

@Composable
private fun CleanerScreen() {
    val context = LocalContext.current
    val backend = SecureStore.get(context, "backend_url") ?: "http://10.0.2.2:8787"
    val key = SecureStore.get(context, "backend_api_key").orEmpty()
    var servers by remember { mutableStateOf<List<ServerItem>>(emptyList()) }
    var report by remember { mutableStateOf<List<String>>(emptyList()) }
    var status by remember { mutableStateOf("Run a read-only audit of a bot-connected server.") }
    var busy by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().background(Ink).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("SERVER CLEANER", color = Accent, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
        Text("Find configuration clutter", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Text("Read-only scan. It never deletes or edits anything.", color = Muted)
        Button(onClick = {
            if (key.length < 32) status = "Connect your backend and enter its API key in Servers first."
            else {
                busy = true
                (context as? ComponentActivity)?.lifecycleScope?.launch {
                    try {
                        val raw = backendGet(backend, key, "/v1/guilds")
                        val array = JSONObject(raw).optJSONArray("guilds") ?: JSONArray()
                        servers = (0 until array.length()).map { i ->
                            val g = array.getJSONObject(i)
                            ServerItem(g.optString("id"), g.optString("name"), g.optInt("memberCount"), 0, 0)
                        }
                        status = "Choose a server to inspect. Found " + servers.size + " bot-connected server(s)."
                    } catch (e: Exception) { status = e.message ?: "Could not load servers." }
                    finally { busy = false }
                }
            }
        }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text("Load servers") }
        Text(status, color = Muted, style = MaterialTheme.typography.bodySmall)
        LazyColumn(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(servers.size) { i ->
                val server = servers[i]
                Card(colors = CardDefaults.cardColors(containerColor = Panel), modifier = Modifier.fillMaxWidth()) {
                    Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(server.name, modifier = Modifier.weight(1f), fontWeight = FontWeight.SemiBold)
                        Button(onClick = {
                            busy = true
                            (context as? ComponentActivity)?.lifecycleScope?.launch {
                                try {
                                    val raw = backendGet(backend, key, "/v1/guilds/" + server.id + "/structure")
                                    val data = JSONObject(raw)
                                    val channels = data.optJSONArray("channels") ?: JSONArray()
                                    val roles = data.optJSONArray("roles") ?: JSONArray()
                                    val names = (0 until channels.length()).map { channels.getJSONObject(it).optString("name").lowercase() }
                                    val duplicateCount = names.groupingBy { it }.eachCount().count { it.value > 1 }
                                    val categories = (0 until channels.length()).map { channels.getJSONObject(it) }.filter { it.optInt("type") == 4 }
                                    val emptyCategories = categories.count { category -> (0 until channels.length()).none { channels.getJSONObject(it).optString("parentId") == category.optString("id") } }
                                    val uncategorized = (0 until channels.length()).count { index ->
                                        val channel = channels.getJSONObject(index)
                                        (channel.optInt("type") == 0 || channel.optInt("type") == 5) && channel.isNull("parentId")
                                    }
                                    report = listOf(
                                        server.name + " — read-only audit",
                                        "Channels: " + channels.length(),
                                        "Roles: " + roles.length(),
                                        "Duplicate channel-name groups: " + duplicateCount,
                                        "Text/announcement channels outside categories: " + uncategorized,
                                        "Empty categories: " + emptyCategories,
                                        "No changes were made. Review each finding before deciding what to change."
                                    )
                                    status = "Audit complete for " + server.name
                                } catch (e: Exception) { status = e.message ?: "Audit failed." }
                                finally { busy = false }
                            }
                        }, enabled = !busy) { Text("Audit") }
                    }
                }
            }
        }
        if (report.isNotEmpty()) {
            HorizontalDivider(color = Color(0xFF303542))
            report.forEach { Text(it, color = Color(0xFFE1E4ED), style = MaterialTheme.typography.bodySmall) }
        }
    }
}
@Composable
private fun AgentScreen() {
    val context = LocalContext.current
    var backend by rememberSaveable { mutableStateOf(SecureStore.get(context, "backend_url") ?: "http://10.0.2.2:8787") }
    var key by rememberSaveable { mutableStateOf(SecureStore.get(context, "backend_api_key") ?: "") }
    var sessionId by rememberSaveable { mutableStateOf("") }
    var prompt by rememberSaveable { mutableStateOf("") }
    var transcript by remember { mutableStateOf("Connect an OpenCode server through the OpenDiscord backend, then create a session.") }
    var approvals by remember { mutableStateOf<List<ApprovalItem>>(emptyList()) }
    var busy by remember { mutableStateOf(false) }

    fun call(path: String, method: String = "GET", payload: JSONObject? = null, result: (String) -> Unit) {
        if (busy) return
        if (key.length < 32) { transcript = "Enter the backend API key (at least 32 characters)."; return }
        busy = true
        (context as? ComponentActivity)?.lifecycleScope?.launch {
            val response = withContext(Dispatchers.IO) {
                try {
                    val url = URL(backend.trim().trimEnd('/') + path)
                    val conn = (url.openConnection() as HttpURLConnection).apply {
                        requestMethod = method
                        connectTimeout = 10000
                        readTimeout = 120000
                        setRequestProperty("Authorization", "Bearer ${key.trim()}")
                        setRequestProperty("Accept", "application/json")
                        if (payload != null) {
                            doOutput = true
                            setRequestProperty("Content-Type", "application/json")
                            outputStream.use { it.write(payload.toString().toByteArray()) }
                        }
                    }
                    val code = conn.responseCode
                    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                    val text = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
                    conn.disconnect()
                    if (code !in 200..299) throw IllegalStateException("HTTP $code: $text")
                    text
                } catch (e: Exception) { "ERROR: ${e.message ?: "OpenCode request failed"}" }
            }
            busy = false
            if (response.startsWith("ERROR:")) transcript = response.removePrefix("ERROR: ")
            else result(response)
        }
    }

    Column(Modifier.fillMaxSize().background(Ink).padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("OPENCODE AGENT", color = Accent, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
        Text("Talk to your server", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        OutlinedTextField(value = backend, onValueChange = { backend = it; SecureStore.put(context, "backend_url", it) }, label = { Text("OpenDiscord backend URL") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = key, onValueChange = { key = it; SecureStore.put(context, "backend_api_key", it) }, label = { Text("Backend API key") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = {
                call("/v1/opencode/sessions", method = "POST", payload = JSONObject().put("title", "OpenDiscord server session")) { raw ->
                    try {
                        val obj = JSONObject(raw)
                        sessionId = obj.optString("id", obj.optString("sessionId"))
                        transcript = if (sessionId.isNotBlank()) "OpenCode session ready: $sessionId" else raw
                    } catch (_: Exception) { transcript = raw }
                }
            }, enabled = !busy, modifier = Modifier.weight(1f)) { Text("New session") }
            Button(onClick = {
                call("/v1/opencode/sessions") { raw -> transcript = raw.take(6000) }
            }, enabled = !busy, modifier = Modifier.weight(1f)) { Text("List sessions") }
        }
        OutlinedTextField(value = sessionId, onValueChange = { sessionId = it }, label = { Text("OpenCode session ID") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = {
                call("/v1/approvals") { raw ->
                    try {
                        val array = JSONObject(raw).optJSONArray("approvals") ?: JSONArray()
                        approvals = (0 until array.length()).map { i ->
                            val item = array.getJSONObject(i)
                            val args = item.optJSONObject("args") ?: JSONObject()
                            ApprovalItem(item.optString("id"), item.optString("action"), item.optString("guildId"), args.optString("name"))
                        }
                    } catch (e: Exception) { transcript = "Could not load approval queue: " + e.message }
                }
            }, enabled = !busy, modifier = Modifier.weight(1f)) { Text("Review approvals") }
            Text(approvals.size.toString() + " pending", color = Accent, modifier = Modifier.align(Alignment.CenterVertically))
        }
        approvals.forEach { approval ->
            Card(colors = CardDefaults.cardColors(containerColor = Panel), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text((if (approval.action == "create_channel") "Create channel #" else "Create role ") + approval.name, fontWeight = FontWeight.SemiBold)
                    Text("Server ID: " + approval.guildId + " • Expires in 5 minutes", color = Muted, style = MaterialTheme.typography.bodySmall)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = {
                            call("/v1/approvals/" + approval.id + "/approve", "POST") { raw ->
                                transcript = "Approved and applied: " + raw
                                approvals = approvals.filterNot { it.id == approval.id }
                            }
                        }, enabled = !busy, modifier = Modifier.weight(1f)) { Text("Approve") }
                        Button(onClick = {
                            call("/v1/approvals/" + approval.id + "/reject", "POST") { raw ->
                                transcript = "Rejected: " + raw
                                approvals = approvals.filterNot { it.id == approval.id }
                            }
                        }, enabled = !busy, modifier = Modifier.weight(1f)) { Text("Reject") }
                    }
                }
            }
        }
        OutlinedTextField(value = prompt, onValueChange = { prompt = it }, label = { Text("Tell the agent what to do…") }, modifier = Modifier.fillMaxWidth(), minLines = 3)
        Button(onClick = {
            val id = sessionId.trim()
            if (id.isBlank() || prompt.isBlank()) { transcript = "Create/select a session and enter a prompt first." }
            else {
                val message = prompt.trim()
                call("/v1/opencode/sessions/$id/message", "POST", JSONObject().put("parts", JSONArray().put(JSONObject().put("type", "text").put("text", message)))) { raw ->
                    transcript = raw.take(10000)
                    prompt = ""
                }
            }
        }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text(if (busy) "Agent working…" else "Send to OpenCode") }
        HorizontalDivider(color = Color(0xFF303542))
        Text("AI actions are proposals only. Nothing changes on Discord until you tap Approve below.", color = Accent, style = MaterialTheme.typography.bodySmall)
        Text("AGENT RESPONSE", color = Muted, style = MaterialTheme.typography.labelLarge)
        LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
            item { Text(transcript, color = Color(0xFFE1E4ED), style = MaterialTheme.typography.bodySmall) }
        }
    }
}
