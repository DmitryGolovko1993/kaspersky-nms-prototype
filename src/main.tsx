import React from 'react';
import ReactDOM from 'react-dom';
import App from './App';
import { HexaProvider } from './HexaProvider';
import './styles.css';

ReactDOM.render(<React.StrictMode><HexaProvider><App /></HexaProvider></React.StrictMode>,document.getElementById('root'));
