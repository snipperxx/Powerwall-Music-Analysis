from flask import Blueprint, render_template, request, session, redirect, url_for, flash, current_app
from functools import wraps

from app.config import Config



bp = Blueprint('auth', __name__)



def login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'logged_in' not in session:
            return redirect(url_for('auth.login', next=request.url))
        return f(*args, **kwargs)
    return decorated_function

@bp.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == 'POST':
        username = request.form.get('username')
        password = request.form.get('password')
        
        if username == Config.ADMIN_USER and password == Config.ADMIN_PASS:
            session.permanent = True
            session['logged_in'] = True
            next_page = request.args.get('next')
            current_app.logger.info(f"Admin login successful: {username}")
            return redirect(next_page or url_for('admin.admin_dashboard'))
        else:
            flash('Invalid credentials')
            current_app.logger.warning(f"Failed login attempt: {username}")
            
    return render_template('login.html')

@bp.route('/logout')
def logout():
    session.pop('logged_in', None)
    return redirect(url_for('auth.login'))