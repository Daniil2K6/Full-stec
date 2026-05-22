import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function ProductDetail() {
  const { id } = useParams();
  const { canManageProducts } = useAuth();
  const [product, setProduct] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient
      .get(`/products/${id}`)
      .then((res) => setProduct(res.data))
      .catch((err) => setError(err.response?.data?.error || 'Товар не найден'));
  }, [id]);

  if (error) return <div className="error">{error}</div>;
  if (!product) return <div className="card">Загрузка...</div>;

  return (
    <div className="card">
      <Link to="/products">← Назад к списку</Link>
      <h1 style={{ marginTop: 16 }}>{product.title}</h1>
      <p>
        <strong>Категория:</strong> {product.category}
      </p>
      <p>
        <strong>Описание:</strong> {product.description || '—'}
      </p>
      <p className="price">{product.price} ₽</p>
      {canManageProducts && (
        <Link to={`/products/${id}/edit`} className="btn" style={{ marginTop: 12 }}>
          Редактировать
        </Link>
      )}
    </div>
  );
}
