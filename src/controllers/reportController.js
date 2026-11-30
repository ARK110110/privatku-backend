import db from '../config/db.js';

export async function createProgressReport(req, res) {
    const tutorId = req.user.user_id;
    const { student_id, schedule_id, topic_taught, student_comprehension, score } = req.body || {};

    try {
        if (!student_id || !topic_taught || String(topic_taught).trim() === '') {
            return res.status(400).json({ message: 'Murid dan topik yang diajarkan wajib diisi.' });
        }

        const numericScore = Number(score);
        if (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > 100) {
            return res.status(400).json({ message: 'Skor harus bernilai antara 0 sampai 100.' });
        }

        let targetScheduleId = schedule_id ? Number(schedule_id) : null;

        if (targetScheduleId) {
            const [validSchedule] = await db.execute(
                `SELECT s.schedule_id
                 FROM schedules s
                 INNER JOIN enrollments e ON e.schedule_id = s.schedule_id
                 WHERE s.schedule_id = ? AND s.tutor_id = ? AND e.student_id = ?`,
                [targetScheduleId, tutorId, student_id]
            );
            if (validSchedule.length === 0) {
                return res.status(403).json({ message: 'Murid tidak terdaftar pada jadwal yang Anda ampu.' });
            }
        } else {
            const [enrolledSchedule] = await db.execute(
                `SELECT s.schedule_id
                 FROM schedules s
                 INNER JOIN enrollments e ON e.schedule_id = s.schedule_id
                 WHERE s.tutor_id = ? AND e.student_id = ?
                 ORDER BY s.schedule_id DESC LIMIT 1`,
                [tutorId, student_id]
            );
            if (enrolledSchedule.length === 0) {
                return res.status(400).json({ message: 'Murid belum terdaftar pada kelas Anda.' });
            }
            targetScheduleId = enrolledSchedule[0].schedule_id;
        }

        const comprehensionText = (student_comprehension && String(student_comprehension).trim() !== '')
            ? String(student_comprehension).trim()
            : null;

        const [result] = await db.execute(
            `INSERT INTO progressreports (schedule_id, student_id, tutor_id, topic_taught, student_comprehension, score)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [targetScheduleId, student_id, tutorId, String(topic_taught).trim(), comprehensionText, numericScore]
        );

        res.status(201).json({
            message: 'Rapor perkembangan murid berhasil disimpan.',
            report_id: result.insertId
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}

export async function getProgressReports(req, res) {
    const { user_id, role } = req.user;

    try {
        let query = `
            SELECT
                r.report_id,
                r.schedule_id,
                r.student_id,
                r.tutor_id,
                r.topic_taught,
                r.student_comprehension,
                r.score,
                r.created_at,
                st.name AS student_name,
                tu.name AS tutor_name,
                c.subject_name,
                c.grade_level,
                s.day_of_week
            FROM progressreports r
            LEFT JOIN users st ON r.student_id = st.user_id
            LEFT JOIN users tu ON r.tutor_id = tu.user_id
            LEFT JOIN schedules s ON r.schedule_id = s.schedule_id
            LEFT JOIN classes c ON s.class_id = c.class_id
            WHERE 1=1
        `;
        const params = [];

        if (role === 'murid') {
            query += ' AND r.student_id = ?';
            params.push(user_id);
        } else if (role === 'tentor') {
            query += ' AND r.tutor_id = ?';
            params.push(user_id);
        }

        query += ' ORDER BY r.created_at DESC, r.report_id DESC';

        const [rows] = await db.execute(query, params);
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}
