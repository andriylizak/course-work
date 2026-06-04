import os
import sqlite3
import hashlib
import datetime
from functools import wraps

import jwt
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS

SECRET_KEY = 'charity_secret_key_2024'
JWT_ALGORITHM = 'HS256'
JWT_EXPIRE_DAYS = 7

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, 'charity.db')
STATIC_DIR = os.path.join(BASE_DIR, 'static')

app = Flask(__name__, static_folder=STATIC_DIR, static_url_path='/static')
app.config['SECRET_KEY'] = SECRET_KEY
CORS(app)

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():

    conn = get_db()
    conn.executescript('''
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT DEFAULT 'user',
            phone TEXT,
            bio TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            description TEXT,
            goal_amount REAL DEFAULT 0,
            collected_amount REAL DEFAULT 0,
            category TEXT,
            organizer_id INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            status TEXT DEFAULT 'active',
            deadline TEXT,
            location TEXT,
            image_url TEXT,
            cancel_reason TEXT,
            FOREIGN KEY (organizer_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS donations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            event_id INTEGER NOT NULL,
            amount REAL NOT NULL,
            message TEXT,
            anonymous INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id),
            FOREIGN KEY (event_id) REFERENCES events(id)
        );

        CREATE TABLE IF NOT EXISTS volunteers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            event_id INTEGER NOT NULL,
            skills TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(user_id, event_id),
            FOREIGN KEY (user_id) REFERENCES users(id),
            FOREIGN KEY (event_id) REFERENCES events(id)
        );

        CREATE TABLE IF NOT EXISTS reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            event_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            content TEXT,
            amount_spent REAL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (event_id) REFERENCES events(id)
        );
    ''')


    cols = [r[1] for r in conn.execute("PRAGMA table_info(events)").fetchall()]
    if 'cancel_reason' not in cols:
        conn.execute('ALTER TABLE events ADD COLUMN cancel_reason TEXT')
        conn.commit()


    has_super = conn.execute("SELECT COUNT(*) FROM users WHERE role='superadmin'").fetchone()[0]
    if has_super == 0:
        conn.execute("UPDATE users SET role='superadmin' WHERE role='admin'")
        conn.commit()


    admin = User.find_by_email(conn, 'admin@charity.ua')
    if not admin:
        admin = User(name='Адміністратор', email='admin@charity.ua',
                     password_hash=User.hash_password('admin123'), role='superadmin',
                     bio='Головний адміністратор платформи ДоброСерце')
        admin.save(conn)


    existing = conn.execute('SELECT COUNT(*) FROM events').fetchone()[0]
    if existing == 0:
        samples = [
            Event(title='Допомога дітям Харкова', description='Збираємо кошти на іграшки, книги та одяг для дітей, що постраждали від війни. Кожна дитина заслуговує на щасливе дитинство.',
                  goal_amount=50000, category='діти', organizer_id=1, location='Харків', deadline='2025-12-31'),
            Event(title='Ліки для госпіталю', description='Терміново потрібні медикаменти для військового шпиталю на сході. Кожна хвилина рахується.',
                  goal_amount=100000, category='медицина', organizer_id=1, location='Запоріжжя', deadline='2025-08-15'),
            Event(title='Відновлення школи', description='Збір коштів на ремонт пошкодженої школи у Миколаєві. 320 дітей чекають повернення до навчання.',
                  goal_amount=200000, category='освіта', organizer_id=1, location='Миколаїв', deadline='2025-09-01'),
            Event(title='Їжа для переселенців', description='Щотижневі продуктові набори для родин вимушених переселенців у Львові.',
                  goal_amount=30000, category='гуманітарна', organizer_id=1, location='Львів', deadline='2025-07-30'),
            Event(title='Дрон для ЗСУ', description='Збір на розвідувальний дрон для захисників нашої країни.',
                  goal_amount=80000, category='армія', organizer_id=1, location='Фронт', deadline='2025-06-30'),
        ]
        for s in samples:
            s.save(conn)
        conn.execute("UPDATE events SET collected_amount = 23400 WHERE id = 1")
        conn.execute("UPDATE events SET collected_amount = 67800 WHERE id = 2")
        conn.execute("UPDATE events SET collected_amount = 45000 WHERE id = 3")
        conn.execute("UPDATE events SET collected_amount = 18500 WHERE id = 4")
        conn.execute("UPDATE events SET collected_amount = 52000 WHERE id = 5")
        conn.commit()
    conn.close()

class User:
    def __init__(self, id=None, name=None, email=None, password_hash=None, role='user', phone=None, bio=None, created_at=None):
        self.id = id
        self.name = name
        self.email = email
        self.password_hash = password_hash
        self.role = role
        self.phone = phone
        self.bio = bio
        self.created_at = created_at

    @staticmethod
    def hash_password(password):
        return hashlib.sha256(password.encode()).hexdigest()

    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'email': self.email,
            'role': self.role,
            'phone': self.phone,
            'bio': self.bio,
            'created_at': self.created_at
        }

    def save(self, conn):
        cursor = conn.cursor()
        cursor.execute(
            'INSERT INTO users (name, email, password_hash, role, phone, bio) VALUES (?, ?, ?, ?, ?, ?)',
            (self.name, self.email, self.password_hash, self.role, self.phone, self.bio)
        )
        conn.commit()
        self.id = cursor.lastrowid
        return self

    @staticmethod
    def find_by_email(conn, email):
        cursor = conn.cursor()
        row = cursor.execute('SELECT * FROM users WHERE email = ?', (email,)).fetchone()
        if row:
            return User(id=row[0], name=row[1], email=row[2], password_hash=row[3], role=row[4], phone=row[5], bio=row[6], created_at=row[7] if len(row) > 7 else None)
        return None

    @staticmethod
    def find_by_id(conn, user_id):
        cursor = conn.cursor()
        row = cursor.execute('SELECT * FROM users WHERE id = ?', (user_id,)).fetchone()
        if row:
            return User(id=row[0], name=row[1], email=row[2], password_hash=row[3], role=row[4], phone=row[5] if len(row) > 5 else None, bio=row[6] if len(row) > 6 else None, created_at=row[7] if len(row) > 7 else None)
        return None


class Event:
    def __init__(self, id=None, title=None, description=None, goal_amount=0.0,
                 collected_amount=0.0, category=None, organizer_id=None,
                 organizer_name=None, created_at=None, status='active',
                 deadline=None, location=None, image_url=None, volunteers_count=0,
                 cancel_reason=None):
        self.id = id
        self.title = title
        self.description = description
        self.goal_amount = goal_amount
        self.collected_amount = collected_amount
        self.category = category
        self.organizer_id = organizer_id
        self.organizer_name = organizer_name
        self.created_at = created_at
        self.status = status
        self.deadline = deadline
        self.location = location
        self.image_url = image_url
        self.volunteers_count = volunteers_count
        self.cancel_reason = cancel_reason

    def progress_percent(self):
        if self.goal_amount <= 0:
            return 0
        return min(100, round((self.collected_amount / self.goal_amount) * 100, 1))

    def to_dict(self):
        return {
            'id': self.id,
            'title': self.title,
            'description': self.description,
            'goal_amount': self.goal_amount,
            'collected_amount': self.collected_amount,
            'progress': self.progress_percent(),
            'category': self.category,
            'organizer_id': self.organizer_id,
            'organizer_name': self.organizer_name,
            'created_at': self.created_at,
            'status': self.status,
            'deadline': self.deadline,
            'location': self.location,
            'image_url': self.image_url,
            'volunteers_count': self.volunteers_count or 0,
            'cancel_reason': self.cancel_reason
        }

    def save(self, conn):
        cursor = conn.cursor()
        cursor.execute(
            '''INSERT INTO events (title, description, goal_amount, collected_amount,
               category, organizer_id, status, deadline, location, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)''',
            (self.title, self.description, self.goal_amount, self.collected_amount,
             self.category, self.organizer_id, self.status, self.deadline, self.location, self.image_url)
        )
        conn.commit()
        self.id = cursor.lastrowid
        return self

    def update_status(self, conn, status, cancel_reason=None):
        self.status = status
        self.cancel_reason = cancel_reason
        conn.execute('UPDATE events SET status = ?, cancel_reason = ? WHERE id = ?',
                     (status, cancel_reason, self.id))
        conn.commit()

    @staticmethod
    def find_all(conn, category=None, status=None, search=None):
        query = '''SELECT e.*, u.name as organizer_name,
                   (SELECT COUNT(*) FROM volunteers v WHERE v.event_id = e.id) as volunteers_count
                   FROM events e
                   LEFT JOIN users u ON e.organizer_id = u.id WHERE 1=1'''
        params = []
        if category:
            query += ' AND e.category = ?'
            params.append(category)
        if status:
            if status == 'finished':
                query += " AND e.status IN ('completed', 'cancelled')"
            else:
                query += ' AND e.status = ?'
                params.append(status)
        if search:
            if search == 'Невизначено':
                query += ' AND (e.location IS NULL OR e.location = "")'
            else:
                sl = search.lower(); su = search.upper(); sc = search.capitalize()
                query += ' AND (e.title LIKE ? OR e.title LIKE ? OR e.title LIKE ? OR e.description LIKE ? OR e.description LIKE ? OR e.description LIKE ? OR e.location LIKE ? OR e.location LIKE ? OR e.location LIKE ?)'
                params.extend(['%'+sl+'%','%'+su+'%','%'+sc+'%','%'+sl+'%','%'+su+'%','%'+sc+'%','%'+sl+'%','%'+su+'%','%'+sc+'%'])
        query += ' ORDER BY e.created_at DESC'
        rows = conn.execute(query, params).fetchall()
        events = []
        for row in rows:


            e = Event(id=row[0], title=row[1], description=row[2], goal_amount=row[3],
                      collected_amount=row[4], category=row[5], organizer_id=row[6],
                      created_at=row[7], status=row[8],
                      deadline=row[9] if len(row) > 9 else None,
                      location=row[10] if len(row) > 10 else None,
                      cancel_reason=row[12] if len(row) > 12 else None,
                      organizer_name=row[13] if len(row) > 13 else None,
                      volunteers_count=row[14] if len(row) > 14 else 0)
            events.append(e.to_dict())
        return events

    @staticmethod
    def find_by_id(conn, event_id):
        row = conn.execute(
            '''SELECT e.*, u.name as organizer_name,
               (SELECT COUNT(*) FROM volunteers v WHERE v.event_id = e.id) as volunteers_count
               FROM events e
               LEFT JOIN users u ON e.organizer_id = u.id WHERE e.id = ?''',
            (event_id,)
        ).fetchone()
        if row:


            return Event(id=row[0], title=row[1], description=row[2], goal_amount=row[3],
                         collected_amount=row[4], category=row[5], organizer_id=row[6],
                         created_at=row[7], status=row[8],
                         deadline=row[9] if len(row) > 9 else None,
                         location=row[10] if len(row) > 10 else None,
                         cancel_reason=row[12] if len(row) > 12 else None,
                         organizer_name=row[13] if len(row) > 13 else None,
                         volunteers_count=row[14] if len(row) > 14 else 0)
        return None


class Donation:
    def __init__(self, id=None, user_id=None, event_id=None, amount=0.0,
                 message=None, donor_name=None, created_at=None, anonymous=False):
        self.id = id
        self.user_id = user_id
        self.event_id = event_id
        self.amount = amount
        self.message = message
        self.donor_name = donor_name
        self.created_at = created_at
        self.anonymous = anonymous

    def to_dict(self):
        return {
            'id': self.id,
            'user_id': self.user_id,
            'event_id': self.event_id,
            'amount': self.amount,
            'message': self.message,
            'donor_name': self.anonymous and 'Анонім' or (self.donor_name or 'Анонім'),
            'created_at': self.created_at,
            'anonymous': self.anonymous
        }

    def save(self, conn):
        cursor = conn.cursor()
        cursor.execute(
            'INSERT INTO donations (user_id, event_id, amount, message, anonymous) VALUES (?, ?, ?, ?, ?)',
            (self.user_id, self.event_id, self.amount, self.message, 1 if self.anonymous else 0)
        )
        conn.execute(
            'UPDATE events SET collected_amount = collected_amount + ? WHERE id = ?',
            (self.amount, self.event_id)
        )
        conn.commit()
        self.id = cursor.lastrowid
        return self

    @staticmethod
    def find_by_event(conn, event_id):
        rows = conn.execute(
            '''SELECT d.*, u.name as donor_name FROM donations d
               LEFT JOIN users u ON d.user_id = u.id
               WHERE d.event_id = ? ORDER BY d.created_at DESC''',
            (event_id,)
        ).fetchall()
        result = []
        for r in rows:
            anon = r[5] if len(r) > 5 else False
            d = Donation(id=r[0], user_id=r[1], event_id=r[2], amount=r[3],
                         message=r[4], created_at=r[6] if len(r) > 6 else None,
                         donor_name=r[7] if len(r) > 7 else None, anonymous=bool(anon))
            result.append(d.to_dict())
        return result

    @staticmethod
    def find_by_user(conn, user_id):
        rows = conn.execute(
            '''SELECT d.id as id, d.amount as amount, d.message as message,
                      d.created_at as created_at, d.event_id as event_id,
                      e.title as event_title, e.status as event_status
               FROM donations d
               LEFT JOIN events e ON d.event_id = e.id
               WHERE d.user_id = ? ORDER BY d.created_at DESC''',
            (user_id,)
        ).fetchall()
        result = []
        for r in rows:
            result.append({
                'id': r['id'],
                'amount': r['amount'],
                'message': r['message'],
                'created_at': r['created_at'],
                'event_id': r['event_id'],

                'event_title': r['event_title'],
                'event_deleted': r['event_title'] is None,
                'event_status': r['event_status']
            })
        return result

    @staticmethod
    def total_by_user(conn, user_id):
        row = conn.execute(
            'SELECT COALESCE(SUM(amount), 0) FROM donations WHERE user_id = ?',
            (user_id,)
        ).fetchone()
        return row[0] if row else 0


class Volunteer:
    def __init__(self, id=None, user_id=None, event_id=None, skills=None, created_at=None, user_name=None):
        self.id = id
        self.user_id = user_id
        self.event_id = event_id
        self.skills = skills
        self.created_at = created_at
        self.user_name = user_name

    def to_dict(self):
        return {
            'id': self.id,
            'user_id': self.user_id,
            'event_id': self.event_id,
            'skills': self.skills,
            'created_at': self.created_at,
            'user_name': self.user_name
        }

    def save(self, conn):
        cursor = conn.cursor()
        cursor.execute(
            'INSERT INTO volunteers (user_id, event_id, skills) VALUES (?, ?, ?)',
            (self.user_id, self.event_id, self.skills)
        )
        conn.commit()
        self.id = cursor.lastrowid
        return self

    @staticmethod
    def find_by_event(conn, event_id):
        rows = conn.execute(
            '''SELECT v.*, u.name FROM volunteers v
               LEFT JOIN users u ON v.user_id = u.id
               WHERE v.event_id = ? ORDER BY v.created_at DESC''',
            (event_id,)
        ).fetchall()
        return [Volunteer(id=r[0], user_id=r[1], event_id=r[2], skills=r[3],
                          created_at=r[4], user_name=r[5]).to_dict() for r in rows]

    @staticmethod
    def check_registered(conn, user_id, event_id):
        row = conn.execute(
            'SELECT id FROM volunteers WHERE user_id = ? AND event_id = ?',
            (user_id, event_id)
        ).fetchone()
        return row is not None

def token_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': 'Токен відсутній'}), 401
        try:
            data = jwt.decode(token, SECRET_KEY, algorithms=['HS256'])
            conn = get_db()
            current_user = User.find_by_id(conn, data['user_id'])
            conn.close()
            if not current_user:
                return jsonify({'error': 'Користувача не знайдено'}), 401
        except Exception:
            return jsonify({'error': 'Невалідний токен'}), 401
        return f(current_user, *args, **kwargs)
    return decorated

def admin_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': 'Токен відсутній'}), 401
        try:
            data = jwt.decode(token, SECRET_KEY, algorithms=['HS256'])
            conn = get_db()
            current_user = User.find_by_id(conn, data['user_id'])
            conn.close()
            if not current_user or current_user.role not in ('admin', 'superadmin'):
                return jsonify({'error': 'Доступ заборонено'}), 403
        except Exception:
            return jsonify({'error': 'Невалідний токен'}), 401
        return f(current_user, *args, **kwargs)
    return decorated


def superadmin_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': 'Токен відсутній'}), 401
        try:
            data = jwt.decode(token, SECRET_KEY, algorithms=['HS256'])
            conn = get_db()
            current_user = User.find_by_id(conn, data['user_id'])
            conn.close()
            if not current_user or current_user.role != 'superadmin':
                return jsonify({'error': 'Лише головний адміністратор може це робити'}), 403
        except Exception:
            return jsonify({'error': 'Невалідний токен'}), 401
        return f(current_user, *args, **kwargs)
    return decorated

@app.route('/')
def index():
    return send_from_directory(STATIC_DIR, 'index.html')

@app.route('/api/register', methods=['POST'])
def register():
    data = request.json
    if not data or not all(k in data for k in ('name', 'email', 'password')):
        return jsonify({'error': 'Заповніть всі поля'}), 400
    conn = get_db()
    if User.find_by_email(conn, data['email']):
        conn.close()
        return jsonify({'error': 'Email вже зареєстровано'}), 409
    user = User(name=data['name'], email=data['email'],
                password_hash=User.hash_password(data['password']),
                phone=data.get('phone'), bio=data.get('bio'))
    user.save(conn)
    conn.close()
    return jsonify({'message': 'Реєстрація успішна'}), 201

@app.route('/api/login', methods=['POST'])
def login():
    data = request.json
    conn = get_db()
    user = User.find_by_email(conn, data.get('email', ''))
    conn.close()
    if not user or user.password_hash != User.hash_password(data.get('password', '')):
        return jsonify({'error': 'Невірний email або пароль'}), 401
    token = jwt.encode({
        'user_id': user.id,
        'exp': datetime.datetime.utcnow() + datetime.timedelta(days=JWT_EXPIRE_DAYS)
    }, SECRET_KEY, algorithm='HS256')
    return jsonify({'token': token, 'user': user.to_dict()})

@app.route('/api/me', methods=['GET'])
@token_required
def get_me(current_user):
    conn = get_db()
    total = Donation.total_by_user(conn, current_user.id)
    my_donations = Donation.find_by_user(conn, current_user.id)
    my_events = conn.execute('SELECT COUNT(*) FROM events WHERE organizer_id = ?', (current_user.id,)).fetchone()[0]
    vol_count = conn.execute('SELECT COUNT(*) FROM volunteers WHERE user_id = ?', (current_user.id,)).fetchone()[0]
    conn.close()
    info = current_user.to_dict()
    info['total_donated'] = total
    info['donations_count'] = len(my_donations)
    info['my_donations'] = my_donations[:10]
    info['my_events_count'] = my_events
    info['volunteer_count'] = vol_count
    return jsonify(info)

@app.route('/api/me', methods=['PUT'])
@token_required
def update_profile(current_user):
    data = request.json
    conn = get_db()
    conn.execute('UPDATE users SET name=?, phone=?, bio=? WHERE id=?',
                 (data.get('name', current_user.name),
                  data.get('phone', current_user.phone),
                  data.get('bio', current_user.bio),
                  current_user.id))
    conn.commit()
    conn.close()
    return jsonify({'message': 'Профіль оновлено'})

@app.route('/api/events', methods=['GET'])
def get_events():
    category = request.args.get('category')
    status = request.args.get('status', 'active')
    search = request.args.get('search')
    conn = get_db()
    events = Event.find_all(conn, category=category,
                            status=status if status != 'all' else None,
                            search=search)
    conn.close()
    return jsonify(events)

@app.route('/api/events/<int:event_id>', methods=['GET'])
def get_event(event_id):
    conn = get_db()
    event = Event.find_by_id(conn, event_id)
    if not event:
        conn.close()
        return jsonify({'error': 'Захід не знайдено'}), 404
    donations = Donation.find_by_event(conn, event_id)
    volunteers = Volunteer.find_by_event(conn, event_id)
    reports = conn.execute('SELECT * FROM reports WHERE event_id = ? ORDER BY created_at DESC', (event_id,)).fetchall()
    conn.close()
    result = event.to_dict()
    result['donations'] = donations
    result['volunteers'] = volunteers
    result['reports'] = [dict(r) for r in reports]
    return jsonify(result)

@app.route('/api/events', methods=['POST'])
@token_required
def create_event(current_user):
    data = request.json
    if not data or not data.get('title'):
        return jsonify({'error': 'Назва обов\'язкова'}), 400
    event = Event(
        title=data['title'],
        description=data.get('description', ''),
        goal_amount=float(data.get('goal_amount', 0)),
        category=data.get('category', 'інше'),
        organizer_id=current_user.id,
        deadline=data.get('deadline'),
        location=data.get('location'),
        image_url=data.get('image_url')
    )
    conn = get_db()
    event.save(conn)
    conn.close()
    return jsonify(event.to_dict()), 201

@app.route('/api/events/<int:event_id>', methods=['PUT'])
@token_required
def update_event(current_user, event_id):
    conn = get_db()
    event = Event.find_by_id(conn, event_id)
    if not event:
        conn.close()
        return jsonify({'error': 'Захід не знайдено'}), 404
    if event.organizer_id != current_user.id and current_user.role not in ('admin', 'superadmin'):
        conn.close()
        return jsonify({'error': 'Немає доступу'}), 403
    data = request.json
    conn.execute('''UPDATE events SET title=?, description=?, goal_amount=?, category=?, deadline=?, location=? WHERE id=?''',
                 (data.get('title', event.title), data.get('description', event.description),
                  float(data.get('goal_amount', event.goal_amount)), data.get('category', event.category),
                  data.get('deadline', event.deadline), data.get('location', event.location), event_id))
    conn.commit()
    conn.close()
    return jsonify({'message': 'Захід оновлено'})

@app.route('/api/events/<int:event_id>', methods=['DELETE'])
@admin_required
def delete_event(current_user, event_id):
    conn = get_db()
    event = Event.find_by_id(conn, event_id)
    if not event:
        conn.close()
        return jsonify({'error': 'Захід не знайдено'}), 404


    conn.execute('DELETE FROM volunteers WHERE event_id = ?', (event_id,))
    conn.execute('DELETE FROM events WHERE id = ?', (event_id,))
    conn.commit()
    conn.close()
    return jsonify({'message': 'Захід видалено'})

@app.route('/api/events/<int:event_id>/status', methods=['PATCH'])
@token_required
def update_event_status(current_user, event_id):
    data = request.json
    conn = get_db()
    event = Event.find_by_id(conn, event_id)
    if not event:
        conn.close()
        return jsonify({'error': 'Захід не знайдено'}), 404

    if event.organizer_id != current_user.id and current_user.role not in ('admin', 'superadmin'):
        conn.close()
        return jsonify({'error': 'Немає доступу. Лише організатор або адмін.'}), 403
    new_status = data.get('status', 'active')
    cancel_reason = None
    if new_status == 'cancelled':
        cancel_reason = (data.get('cancel_reason') or '').strip()
        if not cancel_reason:
            conn.close()
            return jsonify({'error': 'Вкажіть причину скасування заходу'}), 400
    event.update_status(conn, new_status, cancel_reason)
    conn.close()
    return jsonify({'message': 'Статус оновлено'})

@app.route('/api/events/<int:event_id>/donate', methods=['POST'])
@token_required
def donate(current_user, event_id):
    data = request.json
    amount = float(data.get('amount', 0))
    if amount <= 0:
        return jsonify({'error': 'Сума має бути більше 0'}), 400
    conn = get_db()
    event = Event.find_by_id(conn, event_id)
    if not event:
        conn.close()
        return jsonify({'error': 'Захід не знайдено'}), 404
    if event.status != 'active':
        conn.close()
        msg = 'Захід завершено — донати більше не приймаються' if event.status == 'completed' else 'Захід скасовано — донати більше не приймаються'
        return jsonify({'error': msg}), 403
    donation = Donation(user_id=current_user.id, event_id=event_id,
                        amount=amount, message=data.get('message', ''),
                        anonymous=bool(data.get('anonymous', False)))
    donation.save(conn)
    conn.close()
    return jsonify({'message': 'Донат успішно здійснено!', 'amount': amount}), 201

@app.route('/api/events/<int:event_id>/volunteer', methods=['POST'])
@token_required
def register_volunteer(current_user, event_id):
    conn = get_db()
    if Volunteer.check_registered(conn, current_user.id, event_id):
        conn.close()
        return jsonify({'error': 'Ви вже зареєстровані як волонтер'}), 409
    data = request.json or {}
    vol = Volunteer(user_id=current_user.id, event_id=event_id, skills=data.get('skills', ''))
    vol.save(conn)
    conn.close()
    return jsonify({'message': 'Ви зареєстровані як волонтер!'}), 201

@app.route('/api/events/<int:event_id>/volunteer', methods=['DELETE'])
@token_required
def unregister_volunteer(current_user, event_id):
    conn = get_db()
    conn.execute('DELETE FROM volunteers WHERE user_id = ? AND event_id = ?', (current_user.id, event_id))
    conn.commit()
    conn.close()
    return jsonify({'message': 'Реєстрацію скасовано'})

@app.route('/api/events/<int:event_id>/volunteer/check', methods=['GET'])
@token_required
def check_volunteer(current_user, event_id):
    conn = get_db()
    registered = Volunteer.check_registered(conn, current_user.id, event_id)
    conn.close()
    return jsonify({'registered': registered})

@app.route('/api/events/<int:event_id>/reports', methods=['POST'])
@token_required
def create_report(current_user, event_id):
    conn = get_db()
    event = Event.find_by_id(conn, event_id)
    if not event:
        conn.close()
        return jsonify({'error': 'Захід не знайдено'}), 404
    if event.organizer_id != current_user.id and current_user.role not in ('admin', 'superadmin'):
        conn.close()
        return jsonify({'error': 'Немає доступу'}), 403
    data = request.json
    conn.execute('INSERT INTO reports (event_id, title, content, amount_spent) VALUES (?, ?, ?, ?)',
                 (event_id, data.get('title', 'Звіт'), data.get('content', ''), float(data.get('amount_spent', 0))))
    conn.commit()
    conn.close()
    return jsonify({'message': 'Звіт опубліковано'}), 201

@app.route('/api/stats', methods=['GET'])
def get_stats():
    conn = get_db()
    total_events = conn.execute('SELECT COUNT(*) FROM events').fetchone()[0]
    active_events = conn.execute("SELECT COUNT(*) FROM events WHERE status='active'").fetchone()[0]
    total_raised = conn.execute('SELECT COALESCE(SUM(collected_amount), 0) FROM events').fetchone()[0]
    total_donors = conn.execute('SELECT COUNT(DISTINCT user_id) FROM donations').fetchone()[0]
    total_volunteers = conn.execute('SELECT COUNT(*) FROM volunteers').fetchone()[0]
    total_donations = conn.execute('SELECT COUNT(*) FROM donations').fetchone()[0]

    top_donors = conn.execute('''
        SELECT u.name, SUM(d.amount) as total FROM donations d
        JOIN users u ON d.user_id = u.id WHERE d.anonymous = 0
        GROUP BY d.user_id ORDER BY total DESC LIMIT 5
    ''').fetchall()

    categories = conn.execute('''
        SELECT category, COUNT(*) as cnt, COALESCE(SUM(collected_amount),0) as raised
        FROM events GROUP BY category
    ''').fetchall()
    conn.close()
    return jsonify({
        'total_events': total_events,
        'active_events': active_events,
        'total_raised': total_raised,
        'total_donors': total_donors,
        'total_volunteers': total_volunteers,
        'total_donations': total_donations,
        'top_donors': [{'name': r[0], 'total': r[1]} for r in top_donors],
        'categories': [{'category': r[0], 'count': r[1], 'raised': r[2]} for r in categories]
    })

@app.route('/api/admin/users', methods=['GET'])
@admin_required
def get_users(current_user):
    conn = get_db()
    rows = conn.execute('''
        SELECT u.id, u.name, u.email, u.role, u.created_at,
               COALESCE(SUM(d.amount),0) as total_donated,
               COUNT(DISTINCT d.id) as donations_count
        FROM users u LEFT JOIN donations d ON u.id = d.user_id
        GROUP BY u.id ORDER BY u.created_at DESC
    ''').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route('/api/admin/users/<int:user_id>/role', methods=['PATCH'])
@superadmin_required
def update_user_role(current_user, user_id):
    data = request.json
    new_role = data.get('role', 'user')

    if new_role not in ('admin', 'user'):
        return jsonify({'error': 'Можна призначити лише роль admin або user'}), 400
    conn = get_db()
    target = User.find_by_id(conn, user_id)
    if not target:
        conn.close()
        return jsonify({'error': 'Користувача не знайдено'}), 404

    if target.role == 'superadmin':
        conn.close()
        return jsonify({'error': 'Не можна змінювати роль головного адміністратора'}), 403
    conn.execute('UPDATE users SET role = ? WHERE id = ?', (new_role, user_id))
    conn.commit()
    conn.close()
    return jsonify({'message': 'Роль оновлено'})

@app.route('/api/leaderboard', methods=['GET'])
def get_leaderboard():
    conn = get_db()
    donors = conn.execute('''
        SELECT u.name, SUM(d.amount) as total, COUNT(d.id) as count
        FROM donations d JOIN users u ON d.user_id = u.id
        WHERE d.anonymous = 0
        GROUP BY d.user_id ORDER BY total DESC LIMIT 10
    ''').fetchall()
    conn.close()
    return jsonify([{'name': r[0], 'total': r[1], 'count': r[2]} for r in donors])

if __name__ == '__main__':
    init_db()

if __name__ == '__main__':
    init_db()
    app.run(debug=True, port=5000)
