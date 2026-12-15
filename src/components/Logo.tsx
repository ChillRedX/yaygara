import React from 'react';

interface LogoProps {
  className?: string;
}

const getLogoSrc = () => {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}yaygara.svg`;
};

export const Logo: React.FC<LogoProps> = ({ className }) => {
  return (
    <img
      src={getLogoSrc()}
      alt="Yaygara Logo"
      className={className}
      decoding="async"
    />
  );
};