<script>
export default {}
</script>
<style>
/* #ifdef H5 */
/* uni-h5 otherwise preloads its navigation shadow from a CDN after 3 s. */
body::after {
  animation: none !important;
}
.uni-page-head::after {
  background-image: none !important;
}
/* #endif */
page {
  background: #f5f8fc;
  color: #143b55;
  font-family: system-ui, sans-serif;
}
button {
  margin-top: 16px;
  border-radius: 12px;
  color: #123a50;
}
button.primary {
  background: #006b70;
  color: white;
}
button[disabled] {
  opacity: 0.6;
}
</style>
