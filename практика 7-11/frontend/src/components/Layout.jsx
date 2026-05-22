import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Layout({ children }) {
  const { user, logout, isAdmin, canManageProducts } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <>
      <nav>
        <Link to="/" className="brand">
          Магазин
        </Link>
        {user && (
          <>
            <Link to="/products">Товары</Link>
            {canManageProducts && <Link to="/products/new">Новый товар</Link>}
            {isAdmin && <Link to="/users">Пользователи</Link>}
            <span className="badge">
              {user.first_name} ({user.role})
            </span>
            <button type="button" className="btn btn-secondary" onClick={handleLogout}>
              Выйти
            </button>
          </>
        )}
        {!user && (
          <>
            <Link to="/login">Вход</Link>
            <Link to="/register">Регистрация</Link>
          </>
        )}
      </nav>
      <main className="container">{children}</main>
    </>
  );
}
