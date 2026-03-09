import sqlite3pkg from 'sqlite3';
const sqlite3 = sqlite3pkg.verbose();

const DB_PATH = 'bot_database.sqlite';
const db = new sqlite3.Database(DB_PATH);

export function dbRun(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function (err) {
            if (err) reject(err);
            else resolve({ lastID: this.lastID, changes: this.changes });
        });
    });
}

export function dbGet(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

export function dbAll(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

export async function initDatabase() {
    const tables = [
        "CREATE TABLE IF NOT EXISTS infractions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, reason TEXT, severity TEXT, staff TEXT, timestamp TEXT)",
        "CREATE TABLE IF NOT EXISTS promotions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, rank TEXT, staff TEXT, timestamp TEXT)",
        "CREATE TABLE IF NOT EXISTS sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, started_by TEXT, start_time TEXT, end_time TEXT)",
        "CREATE TABLE IF NOT EXISTS legacy_cases (id INTEGER PRIMARY KEY AUTOINCREMENT, case_type TEXT, user_id TEXT, reason TEXT, staff TEXT, timestamp TEXT)",
        "CREATE TABLE IF NOT EXISTS suggestions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, suggestion TEXT, status TEXT, timestamp TEXT)",
        "CREATE TABLE IF NOT EXISTS rr_roles (id INTEGER PRIMARY KEY AUTOINCREMENT, message_id TEXT, emoji TEXT, role_id TEXT)",
        "CREATE TABLE IF NOT EXISTS tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, channel_id TEXT, subject TEXT, status TEXT DEFAULT 'open', claimed_by TEXT, created_at TEXT, closed_at TEXT)",
        "CREATE TABLE IF NOT EXISTS points (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, points INTEGER, reason TEXT, issued_by TEXT, timestamp TEXT)",
        "CREATE TABLE IF NOT EXISTS point_thresholds (id INTEGER PRIMARY KEY AUTOINCREMENT, points_required INTEGER UNIQUE, action TEXT, action_details TEXT)",
        "CREATE TABLE IF NOT EXISTS modlogs (id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT, target_id TEXT, moderator_id TEXT, reason TEXT, details TEXT, timestamp TEXT)",
        "CREATE TABLE IF NOT EXISTS automod_settings (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, feature TEXT, enabled INTEGER DEFAULT 0, config TEXT)",
        "CREATE TABLE IF NOT EXISTS erlc_watchlist (id INTEGER PRIMARY KEY AUTOINCREMENT, roblox_username TEXT, reason TEXT, added_by TEXT, timestamp TEXT)",
        "CREATE TABLE IF NOT EXISTS erlc_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, host_id TEXT, start_time TEXT, end_time TEXT, type TEXT, participants TEXT)",
        "CREATE TABLE IF NOT EXISTS starboard_settings (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, channel_id TEXT, emoji TEXT DEFAULT '⭐', threshold INTEGER DEFAULT 3, self_star INTEGER DEFAULT 0, ignore_channels TEXT DEFAULT '[]')",
        "CREATE TABLE IF NOT EXISTS starboard_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, message_id TEXT, starboard_message_id TEXT, channel_id TEXT, author_id TEXT, star_count INTEGER DEFAULT 0)",
        "CREATE TABLE IF NOT EXISTS giveaways (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, channel_id TEXT, message_id TEXT, prize TEXT, host_id TEXT, winners_count INTEGER, end_time INTEGER, ended INTEGER DEFAULT 0, participants TEXT DEFAULT '[]')",
        "CREATE TABLE IF NOT EXISTS welcome_settings (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, welcome_channel TEXT, leave_channel TEXT, welcome_msg TEXT, leave_msg TEXT, autorole TEXT, enabled INTEGER DEFAULT 1)",
        "CREATE TABLE IF NOT EXISTS afk_users (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, reason TEXT, timestamp TEXT)",
        "CREATE TABLE IF NOT EXISTS reminders (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, channel_id TEXT, reminder TEXT, remind_at TEXT, created_at TEXT)",
        "CREATE TABLE IF NOT EXISTS shifts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, guild_id TEXT, start_time TEXT, end_time TEXT, type TEXT, total_seconds INTEGER)",
        "CREATE TABLE IF NOT EXISTS loa_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, reason TEXT, start_date TEXT, end_date TEXT, status TEXT, reviewed_by TEXT, timestamp TEXT)"
    ];

    for (const sql of tables) {
        await dbRun(sql);
    }

    const existing = await dbGet("SELECT COUNT(*) as count FROM point_thresholds");
    if (existing.count === 0) {
        await dbRun("INSERT INTO point_thresholds (points_required, action, action_details) VALUES (5, 'Verbal Warning', 'Issued a verbal warning')");
        await dbRun("INSERT INTO point_thresholds (points_required, action, action_details) VALUES (10, 'Written Warning', 'Issued a written warning')");
        await dbRun("INSERT INTO point_thresholds (points_required, action, action_details) VALUES (15, 'Suspension', '3 day suspension')");
        await dbRun("INSERT INTO point_thresholds (points_required, action, action_details) VALUES (20, 'Termination', 'Terminated from staff')");
    }
}

export { db };
