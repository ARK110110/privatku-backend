import db from '../config/db.js';

function parseTimeToMinutes(timeStr) {
    if (!timeStr) return null;
    const match = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3] || 0);
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59 || seconds < 0 || seconds > 59) {
        return null;
    }
    return hours * 60 + minutes + seconds / 60;
}

function normalizeTimeFormat(timeStr) {
    const match = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!match) return String(timeStr).trim();
    const hh = String(match[1]).padStart(2, '0');
    const mm = String(match[2]).padStart(2, '0');
    const ss = String(match[3] || '00').padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
}

export async function createSchedule(req, res) {
    const { class_id, tutor_id, day_of_week, start_time, end_time, room_location } = req.body;
    try {
        if (!class_id || !tutor_id || !day_of_week || !start_time || !end_time) {
            return res.status(400).json({ message: 'Data jadwal belum lengkap.' });
        }

        const startMinutes = parseTimeToMinutes(start_time);
        const endMinutes = parseTimeToMinutes(end_time);

        if (startMinutes === null || endMinutes === null) {
            return res.status(400).json({ message: 'Format waktu tidak valid. Gunakan format HH:MM atau HH:MM:SS.' });
        }

        if (startMinutes >= endMinutes) {
            return res.status(400).json({ message: 'Jam mulai harus lebih awal dari jam selesai.' });
        }

        const normStart = normalizeTimeFormat(start_time);
        const normEnd = normalizeTimeFormat(end_time);

        const [clashing] = await db.execute(
            `SELECT schedule_id FROM schedules 
             WHERE tutor_id = ? AND day_of_week = ? 
             AND TIME(start_time) < TIME(?) AND TIME(end_time) > TIME(?)`,
            [tutor_id, day_of_week, normEnd, normStart]
        );

        if (clashing.length > 0) {
            return res.status(400).json({ message: 'Bentrok jadwal terdeteksi untuk tentor ini pada jam tersebut!' });
        }

        const [result] = await db.execute(
            `INSERT INTO schedules (class_id, tutor_id, day_of_week, start_time, end_time, room_location) 
             VALUES (?, ?, ?, ?, ?, ?)`,
            [class_id, tutor_id, day_of_week, normStart, normEnd, room_location || 'Ruang Privat']
        );
        res.status(201).json({ message: 'Jadwal berhasil ditambahkan.', schedule_id: result.insertId });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}

export async function getSchedules(req, res) {
    const { day_of_week } = req.query;
    const { user_id, role } = req.user;

    try {
        let query = `
            SELECT 
                s.schedule_id,
                s.class_id,
                s.tutor_id,
                s.day_of_week,
                s.start_time,
                s.end_time,
                s.room_location,
                c.*,
                u.name AS tutor_name,
                u.phone_number AS tutor_phone,
                1 AS is_enrolled
            FROM schedules s
            LEFT JOIN classes c ON s.class_id = c.class_id
            LEFT JOIN users u ON s.tutor_id = u.user_id
        `;
        const params = [];

        if (role === 'murid') {
            query += ' INNER JOIN enrollments e ON s.schedule_id = e.schedule_id WHERE e.student_id = ?';
            params.push(user_id);
        } else if (role === 'tentor') {
            query += ' WHERE s.tutor_id = ?';
            params.push(user_id);
        } else {
            query += ' WHERE 1=1';
        }

        if (day_of_week && day_of_week !== 'Semua') {
            query += ' AND s.day_of_week = ?';
            params.push(day_of_week);
        }

        query += ' ORDER BY s.start_time ASC';

        const [rows] = await db.execute(query, params);
        const normalized = rows.map((r) => ({
            ...r,
            tutor_phone: r.tutor_phone || '-',
            description: r.description || `Kelas bimbingan ${r.subject_name || ''} tingkat ${r.grade_level || ''} bersama ${r.tutor_name || 'Tentor'}.`
        }));
        res.json(normalized);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}
