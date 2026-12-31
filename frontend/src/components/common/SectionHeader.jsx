// src/components/common/SectionHeader.jsx
import { Link } from 'react-router-dom';

export default function SectionHeader({ eyebrow, title, subtitle, linkTo, linkLabel }) {
  return (
    <div className="section-header">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {linkTo && (
        <Link to={linkTo} className="section-header__link">
          {linkLabel} →
        </Link>
      )}
    </div>
  );
}
