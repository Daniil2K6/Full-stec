import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import apiClient from '../api/client';

export default function ProductForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const [form, setForm] = useState({
    title: '',
    category: '',
    description: '',
    price: '',
  });
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isEdit) return;
    apiClient.get(`/products/${id}`).then((res) => {
      const p = res.data;
      setForm({
        title: p.title,
        category: p.category,
        description: p.description || '',
        price: String(p.price),
      });
    });
  }, [id, isEdit]);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const payload = {
      ...form,
      price: Number(form.price),
    };
    try {
      if (isEdit) {
        await apiClient.put(`/products/${id}`, payload);
        navigate(`/products/${id}`);
      } else {
        const { data } = await apiClient.post('/products', payload);
        navigate(`/products/${data.id}`);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Ошибка сохранения');
    }
  };

  return (
    <div className="card" style={{ maxWidth: 520 }}>
      <h1>{isEdit ? 'Редактирование товара' : 'Новый товар'}</h1>
      <form onSubmit={handleSubmit}>
        <label>Название</label>
        <input name="title" value={form.title} onChange={handleChange} required />
        <label>Категория</label>
        <input name="category" value={form.category} onChange={handleChange} required />
        <label>Описание</label>
        <textarea
          name="description"
          rows={3}
          value={form.description}
          onChange={handleChange}
        />
        <label>Цена</label>
        <input
          name="price"
          type="number"
          min="0"
          value={form.price}
          onChange={handleChange}
          required
        />
        {error && <div className="error">{error}</div>}
        <button type="submit" className="btn">
          Сохранить
        </button>
      </form>
    </div>
  );
}
