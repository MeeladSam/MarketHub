import { AuthContext } from '../../context/auth-context.js';
import { useContext } from 'react';
// src/components/common/Navbar.jsx
import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import SearchBar from './SearchBar.jsx';

export default function Navbar() {
  const { user } = useContext(AuthContext);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const handleSearch = (q) => {
    setOpen(false);
    navigate(q ? `/stores?q=${encodeURIComponent(q)}` : '/stores');
  };

  return (
    <header className="navbar">
      <div className="container navbar__inner">
        <Link to="/" className="logo" onClick={() => setOpen(false)}>
          <span className="logo__mark">M</span>
          Market<strong>Hub</strong>
        </Link>

        <div className="navbar__search">
          <SearchBar onSearch={handleSearch} buttonLabel="Go" />
        </div>

        <button
          className="navbar__toggle"
          aria-label="Toggle menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <span />
          <span />
          <span />
        </button>

        <nav className={`navbar__links ${open ? 'is-open' : ''}`}>
          <NavLink to="/" end onClick={() => setOpen(false)}>
            Home
          </NavLink>
          <NavLink to="/stores" onClick={() => setOpen(false)}>
            Stores
          </NavLink>
          {!user && <NavLink to="/register">Register</NavLink>}
          <Link to={user ? '/profile' : '/login'} className="btn btn--primary btn--sm">
            {user ? 'My account' : 'Login'}
          </Link>
        </nav>
      </div>
    </header>
  );
}
