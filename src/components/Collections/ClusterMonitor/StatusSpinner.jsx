import React from 'react';
import { Box } from '@mui/material';
import { LoaderCircle } from 'lucide-react';

/**
 * Spinning icon for the status banners of running cluster operations.
 * @return {React.JSX.Element}
 */
const StatusSpinner = () => (
  <Box
    component={LoaderCircle}
    size={18}
    aria-hidden="true"
    sx={{
      animation: 'clusterStatusSpin 1.2s linear infinite',
      '@keyframes clusterStatusSpin': { to: { transform: 'rotate(360deg)' } },
      '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
    }}
  />
);

export default StatusSpinner;
