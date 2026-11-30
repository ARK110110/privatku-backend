import db from '../config/db.js';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import cloudinary from '../config/cloudinary.js';

export async function login(req, res) {
    const { email, password } = req.body;
    try {
        if (!email || !password) {
            return res.status(400).json({ message: 'Email dan kata sandi wajib diisi.' });
        }

        const [rows] = await db.execute('SELECT * FROM users WHERE email = ?', [email]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
        }

        const user = rows[0];
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(401).json({ message: 'Kata sandi salah.' });
        }

        const token = jwt.sign(
            { user_id: user.user_id, role: user.role, name: user.name },
            process.env.JWT_SECRET || 'secret_key',
            { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
        );

        res.json({
            message: 'Login berhasil',
            token,
            user: {
                user_id: user.user_id,
                name: user.name,
                email: user.email,
                phone_number: user.phone_number,
                role: user.role,
                avatar_url: user.avatar_url || null
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}

export async function register(req, res) {
    const { name, phone_number, email, password } = req.body;
    try {
        if (!name || !email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Nama, email, dan password wajib diisi.'
            });
        }

        const [existedUser] = await db.execute(
            'SELECT user_id FROM users WHERE email = ?',
            [email]
        );
        if (existedUser.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'Email sudah digunakan.'
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const [result] = await db.execute(
            `INSERT INTO users (role, name, phone_number, email, password)
             VALUES (?, ?, ?, ?, ?)`,
            ['murid', name, phone_number || null, email, hashedPassword]
        );

        res.status(201).json({
            success: true,
            message: 'Registrasi berhasil, silakan login.',
            user_id: result.insertId
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}

export async function getMe(req, res) {
    try {
        const [rows] = await db.execute(
            'SELECT * FROM users WHERE user_id = ?',
            [req.user.user_id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ message: 'User tidak ditemukan.' });
        }
        const u = rows[0];
        res.json({
            user_id: u.user_id,
            name: u.name,
            phone_number: u.phone_number,
            email: u.email,
            role: u.role,
            avatar_url: u.avatar_url || null
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}

export async function updateProfile(req, res) {
    const userId = req.user.user_id;
    const { name, phone_number, avatar_base64 } = req.body || {};

    try {
        if (!name || String(name).trim() === '') {
            return res.status(400).json({ message: 'Nama lengkap wajib diisi.' });
        }

        const [rows] = await db.execute('SELECT * FROM users WHERE user_id = ?', [userId]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'User tidak ditemukan.' });
        }

        const currentUser = rows[0];
        let nextAvatarUrl = currentUser.avatar_url || null;
        let nextAvatarPublicId = currentUser.avatar_public_id || null;

        if (avatar_base64 && String(avatar_base64).trim() !== '') {
            const rawStr = String(avatar_base64).trim();
            const dataUri = rawStr.startsWith('data:image/')
                ? rawStr
                : `data:image/jpeg;base64,${rawStr}`;

            const uploadResult = await cloudinary.uploader.upload(dataUri, {
                folder: 'privatku/avatars',
                public_id: `user_${userId}_${Date.now()}`,
                resource_type: 'image'
            });

            if (currentUser.avatar_public_id) {
                try {
                    await cloudinary.uploader.destroy(currentUser.avatar_public_id);
                } catch (_) {}
            }

            nextAvatarUrl = uploadResult.secure_url;
            nextAvatarPublicId = uploadResult.public_id;
        }

        const cleanName = String(name).trim();
        const cleanPhone = (phone_number !== undefined && phone_number !== null && String(phone_number).trim() !== '')
            ? String(phone_number).trim()
            : null;

        try {
            await db.execute(
                `UPDATE users
                 SET name = ?, phone_number = ?, avatar_url = ?, avatar_public_id = ?
                 WHERE user_id = ?`,
                [cleanName, cleanPhone, nextAvatarUrl, nextAvatarPublicId, userId]
            );
        } catch (dbErr) {
            if (dbErr.code === 'ER_BAD_FIELD_ERROR') {
                await db.execute(
                    `UPDATE users SET name = ?, phone_number = ? WHERE user_id = ?`,
                    [cleanName, cleanPhone, userId]
                );
            } else {
                throw dbErr;
            }
        }

        res.json({
            message: 'Profil berhasil diperbarui.',
            user: {
                user_id: currentUser.user_id,
                name: cleanName,
                email: currentUser.email,
                phone_number: cleanPhone,
                role: currentUser.role,
                avatar_url: nextAvatarUrl
            }
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ message: 'Nomor telepon sudah digunakan akun lain.' });
        }
        res.status(500).json({ error: error.message });
    }
}

export async function getStudents(req, res) {
    try {
        const [rows] = await db.execute(
            "SELECT user_id, name, email, phone_number, role FROM users WHERE role = 'murid' ORDER BY name ASC"
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}

export async function getTutors(req, res) {
    try {
        const [rows] = await db.execute(
            "SELECT user_id, name, email, phone_number, role FROM users WHERE role = 'tentor' ORDER BY name ASC"
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}

export async function getAllUsers(req, res) {
    try {
        const [rows] = await db.execute(
            "SELECT user_id, name, email, phone_number, role FROM users ORDER BY user_id DESC"
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}

export async function updateUserRole(req, res) {
    const { userId } = req.params;
    const { role } = req.body;
    const allowedRoles = ['murid', 'tentor', 'admin'];

    try {
        if (!allowedRoles.includes(role)) {
            return res.status(400).json({ message: 'Role tidak valid. Gunakan murid, tentor, atau admin.' });
        }

        const [existing] = await db.execute('SELECT user_id, name, role FROM users WHERE user_id = ?', [userId]);
        if (existing.length === 0) {
            return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
        }

        await db.execute('UPDATE users SET role = ? WHERE user_id = ?', [role, userId]);
        res.json({
            message: `Role ${existing[0].name} berhasil diubah menjadi ${role}.`,
            user_id: Number(userId),
            role
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}

export async function deleteUser(req, res) {
    const { userId } = req.params;
    const adminId = req.user.user_id;

    if (Number(userId) === Number(adminId)) {
        return res.status(400).json({ message: 'Anda tidak dapat menghapus akun sendiri.' });
    }

    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        const [existing] = await conn.execute('SELECT * FROM users WHERE user_id = ?', [userId]);
        if (existing.length === 0) {
            await conn.rollback();
            return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
        }

        const target = existing[0];
        if (target.role === 'admin') {
            await conn.rollback();
            return res.status(403).json({ message: 'Akun dengan role admin tidak dapat dihapus.' });
        }

        if (target.avatar_public_id) {
            try {
                await cloudinary.uploader.destroy(target.avatar_public_id);
            } catch (_) {}
        }

        await conn.execute('DELETE FROM enrollments WHERE student_id = ?', [userId]);
        await conn.execute('DELETE FROM attendances WHERE student_id = ?', [userId]);

        try {
            await conn.execute('DELETE FROM progressreports WHERE student_id = ? OR tutor_id = ?', [userId, userId]);
        } catch (_) {}

        try {
            await conn.execute(
                'DELETE p FROM payments p INNER JOIN invoices i ON p.invoice_id = i.invoice_id WHERE i.student_id = ?',
                [userId]
            );
            await conn.execute('UPDATE payments SET confirmed_by = NULL WHERE confirmed_by = ?', [userId]);
        } catch (_) {}

        await conn.execute('DELETE FROM invoices WHERE student_id = ?', [userId]);

        const [tutorSchedules] = await conn.execute('SELECT schedule_id FROM schedules WHERE tutor_id = ?', [userId]);
        for (const sch of tutorSchedules) {
            await conn.execute('DELETE FROM enrollments WHERE schedule_id = ?', [sch.schedule_id]);
            await conn.execute('DELETE FROM attendances WHERE schedule_id = ?', [sch.schedule_id]);
            try {
                await conn.execute('DELETE FROM attendance_sessions WHERE schedule_id = ?', [sch.schedule_id]);
            } catch (_) {}
            try {
                await conn.execute('DELETE FROM progressreports WHERE schedule_id = ?', [sch.schedule_id]);
            } catch (_) {}
        }
        await conn.execute('DELETE FROM schedules WHERE tutor_id = ?', [userId]);

        await conn.execute('DELETE FROM users WHERE user_id = ?', [userId]);
        await conn.commit();

        res.json({
            message: `Pengguna ${target.name} berhasil dihapus.`,
            user_id: Number(userId)
        });
    } catch (error) {
        await conn.rollback();
        res.status(500).json({ error: error.message });
    } finally {
        conn.release();
    }
}
