import { isRef, onMounted, onUnmounted, unref, watch } from 'vue';

export const useEventListener = (target, event, handler) => {
  const eventHandler = (event) => {
    handler(event);
  };
  if (isRef(target)) {
    watch(target, (value, oldValue) => {
      oldValue?.removeEventListener(event, eventHandler);
      value?.addEventListener(event, eventHandler);
    });
  } else {
    onMounted(() => {
      target.addEventListener(event, eventHandler);
    });
  }

  const removeEventListener = () => {
    unref(target)?.removeEventListener(event, eventHandler);
  };

  onUnmounted(() => {
    removeEventListener();
  });

  return removeEventListener;
};

export default useEventListener;
