import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { Box, CardMedia, Modal, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useParams } from 'react-router';
import { useImageAuthorization, useImageSrc } from './imageAuthorization';

// Empty bordered box shown while an authorized image loads, or when it fails to load.
function ImagePlaceholder({ url, sx, onClick }) {
  const theme = useTheme();
  return (
    <Box
      role="img"
      aria-label={url}
      title={url}
      onClick={onClick}
      sx={{
        width: '120px',
        height: '120px',
        aspectRatio: '1/1',
        border: `1px solid ${theme.palette.divider}`,
        borderRadius: '5px',
        ...sx,
      }}
    />
  );
}

ImagePlaceholder.propTypes = {
  url: PropTypes.string.isRequired,
  sx: PropTypes.object,
  onClick: PropTypes.func,
};

function AuthCardMedia({ url, collectionName, sx, onClick }) {
  const { pending, authorization } = useImageAuthorization(collectionName, url);
  const { src } = useImageSrc(url, authorization, pending);

  if (!src) {
    return <ImagePlaceholder url={url} sx={sx} onClick={onClick} />;
  }

  return <CardMedia component="img" sx={sx} image={src} alt={url} onClick={onClick} />;
}

AuthCardMedia.propTypes = {
  url: PropTypes.string.isRequired,
  collectionName: PropTypes.string,
  sx: PropTypes.object,
  onClick: PropTypes.func,
};

function AuthImg({ url, collectionName, style }) {
  const { pending, authorization } = useImageAuthorization(collectionName, url);
  const { src } = useImageSrc(url, authorization, pending);

  if (!src) {
    return <ImagePlaceholder url={url} />;
  }

  return <img src={src} alt={url} style={style} />;
}

AuthImg.propTypes = {
  url: PropTypes.string.isRequired,
  collectionName: PropTypes.string,
  style: PropTypes.object,
};

function PointImage({ data, sx, collectionName: collectionNameProp }) {
  const theme = useTheme();
  const params = useParams();
  const collectionName = collectionNameProp ?? params.collectionName;
  const [fullScreenImg, setFullScreenImg] = useState(null);
  const renderImages = () => {
    const images = [];

    function isImgUrl(string) {
      let url;
      try {
        url = new URL(string);
      } catch (_) {
        return false;
      }
      if (url) {
        return /\.(jpg|jpeg|png|webp|gif|svg)$/.test(url.pathname);
      }
      return false;
    }

    // Loop through the object's properties
    for (const key in data) {
      if (typeof data[key] == 'string') {
        // Check if the value is an image URL
        if (isImgUrl(data[key])) {
          images.push(
            <Box
              key={key}
              sx={{
                py: 1,
                px: 0.5,
                ml: 5,
              }}
            >
              <AuthCardMedia
                url={data[key]}
                collectionName={collectionName}
                sx={{
                  width: '120px',
                  height: '120px',
                  aspectRatio: '1/1',
                  wordWrap: 'break-word',
                  border: `1px solid ${theme.palette.divider}`,
                  borderRadius: '5px',
                  ...sx,
                }}
                onClick={() => setFullScreenImg(data[key])}
              />
            </Box>
          );
        }
      }
    }

    return images;
  };

  const images = renderImages();

  if (images.length === 0) {
    return null;
  }

  return (
    <Box>
      {images}
      <Modal
        open={!!fullScreenImg}
        onClose={() => setFullScreenImg(null)}
        slotProps={{
          backdrop: {
            sx: { cursor: 'pointer' },
            title: 'Click to close',
          },
        }}
      >
        <Box
          sx={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%,-50%)',
            maxWidth: '100%',
            maxHeight: '100%',
            '&:focus': { outline: 'none' },
          }}
        >
          <Typography
            variant="h6"
            component="p"
            onClick={() => setFullScreenImg(null)}
            sx={{
              position: 'absolute',
              top: '-60px',
              right: 0,
              padding: 1,
              cursor: 'pointer',
              color: theme.palette.common.white,
              backgroundColor: alpha(theme.palette.common.black, 0.5),
              borderRadius: '5px',
            }}
          >
            Close [ESC]
          </Typography>
          {fullScreenImg && (
            <AuthImg
              url={fullScreenImg}
              collectionName={collectionName}
              style={{
                maxWidth: '100%',
                maxHeight: '100%',
              }}
            />
          )}
        </Box>
      </Modal>
    </Box>
  );
}
PointImage.propTypes = {
  data: PropTypes.object.isRequired,
  sx: PropTypes.object,
  collectionName: PropTypes.string, // Defaults to the `:collectionName` route param.
  xs: PropTypes.number, // Size of the image grid item. Default is 3.
};

export default PointImage;
