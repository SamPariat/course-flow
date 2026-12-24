import { configure } from '@testing-library/react';

// How long a test waits for something to appear. The usual second is not enough on a busy computer.
configure({ asyncUtilTimeout: 5000 });
