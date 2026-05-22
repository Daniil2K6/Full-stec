import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function Products() {
  const { canManageProducts, isAdmin } = useAuth();
  const [products, setProducts] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient
      .get('/products')
      .then((res) => setProducts(res.data))
      .catch((err) => setError(err.response?.data?.error || 'Ошибка загрузки'));
  }, []);

  const handleDelete = async (id) => {
    if (!window.confirm('Удалить товар?')) return;
    try {
      await apiClient.delete(`/products/${id}`);
      setProducts((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      alert(err.response?.data?.error || 'Ошибка удаления');
    }
  };

  if (error) return <div className="error">{error}</div>;

  return (
    <div>
      <h1>Каталог товаров</h1>
      {canManageProducts && (
        <Link to="/products/new" className="btn" style={{ marginBottom: 16 }}>
          + Добавить товар
        </Link>
      )}
      <div className="grid">
        {products.map((p) => (
          <div key={p.id} className="product-card">
            <h3>{p.title}</h3>
            <div className="badge">{p.category}</div>
            <p style={{ fontSize: 14, color: '#64748b' }}>{p.description}</p>
            <div className="price">{p.price} ₽</div>
            <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Link to={`/products/${p.id}`}>Подробнее</Link>
              {canManageProducts && (
                <Link to={`/products/${p.id}/edit`}>Изменить</Link>
              )}
              {isAdmin && (
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ padding: '4px 10px', fontSize: 12 }}
                  onClick={() => handleDelete(p.id)}
                >
                  Удалить
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
