import { useEffect, useState } from 'react';
import apiClient from '../api/client';

export default function Users() {
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});

  const loadUsers = () => {
    apiClient
      .get('/users')
      .then((res) => setUsers(res.data))
      .catch((err) => setError(err.response?.data?.error || 'Ошибка загрузки'));
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const startEdit = (user) => {
    setEditingId(user.id);
    setEditForm({
      first_name: user.first_name,
      last_name: user.last_name,
      role: user.role,
      blocked: user.blocked,
    });
  };

  const saveEdit = async (id) => {
    try {
      await apiClient.put(`/users/${id}`, editForm);
      setEditingId(null);
      loadUsers();
    } catch (err) {
      alert(err.response?.data?.error || 'Ошибка сохранения');
    }
  };

  const blockUser = async (id) => {
    if (!window.confirm('Заблокировать пользователя?')) return;
    try {
      await apiClient.delete(`/users/${id}`);
      loadUsers();
    } catch (err) {
      alert(err.response?.data?.error || 'Ошибка блокировки');
    }
  };

  if (error) return <div className="error">{error}</div>;

  return (
    <div>
      <h1>Управление пользователями</h1>
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Email</th>
              <th>Имя</th>
              <th>Роль</th>
              <th>Статус</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.email}</td>
                <td>
                  {editingId === u.id ? (
                    <>
                      <input
                        value={editForm.first_name}
                        onChange={(e) =>
                          setEditForm({ ...editForm, first_name: e.target.value })
                        }
                        style={{ width: 90, marginRight: 4 }}
                      />
                      <input
                        value={editForm.last_name}
                        onChange={(e) =>
                          setEditForm({ ...editForm, last_name: e.target.value })
                        }
                        style={{ width: 90 }}
                      />
                    </>
                  ) : (
                    `${u.first_name} ${u.last_name}`
                  )}
                </td>
                <td>
                  {editingId === u.id ? (
                    <select
                      value={editForm.role}
                      onChange={(e) =>
                        setEditForm({ ...editForm, role: e.target.value })
                      }
                    >
                      <option value="user">user</option>
                      <option value="seller">seller</option>
                      <option value="admin">admin</option>
                    </select>
                  ) : (
                    <span className="badge">{u.role}</span>
                  )}
                </td>
                <td>{u.blocked ? 'Заблокирован' : 'Активен'}</td>
                <td>
                  {editingId === u.id ? (
                    <>
                      <button
                        type="button"
                        className="btn"
                        style={{ marginRight: 4 }}
                        onClick={() => saveEdit(u.id)}
                      >
                        Сохранить
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setEditingId(null)}
                      >
                        Отмена
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ marginRight: 4 }}
                        onClick={() => startEdit(u)}
                      >
                        Изменить
                      </button>
                      {!u.blocked && u.role !== 'admin' && (
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => blockUser(u.id)}
                        >
                          Заблокировать
                        </button>
                      )}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
