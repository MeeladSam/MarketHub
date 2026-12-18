
import { useState } from 'react';

export default function SearchBar({
  defaultValue = '',
  placeholder = 'Search stores and products...',
  onSearch,
  buttonLabel = 'Search',
  className = '',
}) {
  const [value, setValue] = useState(defaultValue);

  const submit = (event) => {
    event.preventDefault();
    onSearch?.(value.trim());
  };

  return (
    <form
      className={`searchbar ${className}`}
      role="search"
      onSubmit={submit}
    >
      <svg
        className="searchbar__icon"
        viewBox="0 0 24 24"
        width="20"
        height="20"
        aria-hidden="true"
      >
        <path
          d="M10.5 3a7.5 7.5 0 105.3 12.8l4.2 4.2 1.4-1.4-4.2-4.2A7.5 7.5 0 0010.5 3zm0 2a5.5 5.5 0 110 11 5.5 5.5 0 010-11z"
          fill="currentColor"
        />
      </svg>

      <input
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label="Search stores and products"
        onChange={(event) => setValue(event.target.value)}
      />

      <button
        type="submit"
        className="btn btn--primary btn--sm"
      >
        {buttonLabel}
      </button>
    </form>
  );
}
