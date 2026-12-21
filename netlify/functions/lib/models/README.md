# Models

`face_detection_yunet_2023mar.onnx` — YuNet face detector from the OpenCV Model
Zoo (`models/face_detection_yunet`), MIT License, Copyright (c) 2023 Shiqi Yu.
Used only to find where a face sits in an archive image so tiles, Spell Sheets
and cards can crop around it. No identity is inferred or stored: the result is
one focal point (x/y percentages) per image checksum.
