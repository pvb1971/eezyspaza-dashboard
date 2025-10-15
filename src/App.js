import React, { useState, useEffect } from 'react';
import './App.css';

// Configuration - change this for development vs production
const API_BASE_URL = process.env.REACT_APP_API_URL || 'https://eezyspaza-backend1.onrender.com';

const EezySpazaDashboard = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchOrders();
  }, []);

  const fetchOrders = async () => {
    try {
      setLoading(true);
      // FIXED: Use deployed backend URL instead of localhost
      const response = await fetch(`${API_BASE_URL}/admin/orders`);
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      
      const data = await response.json();
      console.log('API Response:', data);
      
      if (data.orders && Array.isArray(data.orders)) {
        const mappedOrders = data.orders.map(order => {
          console.log('Processing order:', order.id);
          
          // Try multiple sources for items
          let orderItems = [];
          
          // Method 1: Check items at root level (new format from our fix)
          if (order.items && Array.isArray(order.items)) {
            orderItems = order.items.map(item => ({
              name: item.name || item.description || 'Unknown Item',
              quantity: item.quantity || 1,
              price: item.price || (item.amount || 0) / 100
            }));
            console.log('Items from order.items:', orderItems);
          }
          
          // Method 2: Check line_items at root level (Yoco format)
          if (orderItems.length === 0 && order.line_items && Array.isArray(order.line_items)) {
            orderItems = order.line_items.map(item => ({
              name: item.description || item.displayName || item.name || 'Unknown Item',
              quantity: item.quantity || 1,
              price: (item.amount || 0) / 100
            }));
            console.log('Items from line_items:', orderItems);
          }
          
          // Method 3: Check metadata.items (stringified JSON)
          if (orderItems.length === 0 && order.metadata?.items) {
            try {
              const parsedItems = JSON.parse(order.metadata.items);
              if (Array.isArray(parsedItems)) {
                orderItems = parsedItems.map(item => ({
                  name: item.name,
                  quantity: item.quantity,
                  price: item.price || (item.total / item.quantity) || ((item.amount || 0) / 100)
                }));
                console.log('Items from metadata.items:', orderItems);
              }
            } catch (e) {
              console.error('Error parsing metadata.items:', e);
            }
          }
          
          // If still no items, create a placeholder
          if (orderItems.length === 0) {
            console.warn('No items found for order:', order.id);
            orderItems = [{
              name: 'Items not available',
              quantity: 0,
              price: 0
            }];
          }
          
          console.log('Final items for order:', orderItems);
          
          return {
            id: order.id,
            customer: order.customer_info?.customer_name || 
                     order.metadata?.customer_name || 
                     'Unknown Customer',
            email: order.customer_info?.customer_email || 
                  order.metadata?.customer_email || 
                  'No email provided',
            phone: order.customer_info?.customer_phone || 
                   order.metadata?.customer_phone || 
                   'No phone',
            address: `${order.customer_info?.customer_address || order.metadata?.customer_address || ''} ${order.customer_info?.customer_city || order.metadata?.customer_city || ''}`.trim() || 'No address',
            items: orderItems,
            total: (order.amount_display || (order.amount / 100) || 0),
            status: order.status || 'pending',
            orderTime: order.created_at?._seconds ? 
              new Date(order.created_at._seconds * 1000).toLocaleString() : 
              (order.createdAt ? new Date(order.createdAt).toLocaleString() : 'Unknown time'),
            estimatedDelivery: order.estimated_delivery || 'ETA not set'
          };
        });
        
        console.log('Mapped orders:', mappedOrders);
        setOrders(mappedOrders);
      } else {
        console.warn('No orders found in API response');
        setOrders([]);
      }
    } catch (error) {
      console.error('Error fetching orders:', error);
      setOrders([]);
    } finally {
      setLoading(false);
    }
  };

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [filterStatus, setFilterStatus] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [notifications, setNotifications] = useState([]);

  const statusConfig = {
    pending: { color: '#fbbf24', bgColor: '#fef3c7', label: 'Pending' },
    completed: { color: '#10b981', bgColor: '#d1fae5', label: 'Completed' }, // Added completed status
    confirmed: { color: '#3b82f6', bgColor: '#dbeafe', label: 'Confirmed' },
    preparing: { color: '#f97316', bgColor: '#fed7aa', label: 'Preparing' },
    out_for_delivery: { color: '#8b5cf6', bgColor: '#e9d5ff', label: 'Out for Delivery' },
    delivered: { color: '#10b981', bgColor: '#d1fae5', label: 'Delivered' },
    cancelled: { color: '#ef4444', bgColor: '#fee2e2', label: 'Cancelled' }
  };

  const updateOrderStatus = (orderId, newStatus) => {
    setOrders(orders.map(order => 
      order.id === orderId ? { ...order, status: newStatus } : order
    ));
    
    setNotifications(prev => [...prev, {
      id: Date.now(),
      message: `Order ${orderId} status updated to ${statusConfig[newStatus].label}`,
      time: new Date().toLocaleTimeString(),
      type: 'success'
    }]);
  };

  const sendWhatsAppNotification = async (order) => {
    try {
      // FIXED: Use API_BASE_URL
      const response = await fetch(`${API_BASE_URL}/api/send-whatsapp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.id,
          status: order.status,
          orderData: {
            id: order.id,
            customer_info: {
              customer_name: order.customer,
              customer_phone: order.phone,
              customer_email: order.email
            },
            order_reference: order.id,
            amount_display: order.total,
            items: order.items,
            status: order.status
          }
        })
      });
      
      const data = await response.json();
      
      if (data.success) {
        setNotifications(prev => [...prev, {
          id: Date.now(),
          message: `WhatsApp sent to ${order.customer}`,
          time: new Date().toLocaleTimeString(),
          type: 'success'
        }]);
      } else {
        throw new Error(data.error || 'Failed to send');
      }
    } catch (error) {
      console.error('WhatsApp error:', error);
      setNotifications(prev => [...prev, {
        id: Date.now(),
        message: `WhatsApp failed: ${error.message}`,
        time: new Date().toLocaleTimeString(),
        type: 'error'
      }]);
    }
  };

  const filteredOrders = (orders || []).filter(order => {
    const matchesStatus = filterStatus === 'all' || order.status === filterStatus;
    const matchesSearch = (order.customer || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                         (order.id || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                         (order.phone || '').includes(searchTerm);
    return matchesStatus && matchesSearch;
  });

  const orderStats = {
    total: orders.length,
    pending: orders.filter(o => o.status === 'pending').length,
    completed: orders.filter(o => o.status === 'completed').length,
    confirmed: orders.filter(o => o.status === 'confirmed').length,
    preparing: orders.filter(o => o.status === 'preparing').length,
    out_for_delivery: orders.filter(o => o.status === 'out_for_delivery').length,
    delivered: orders.filter(o => o.status === 'delivered').length
  };

  const totalRevenue = orders
    .filter(o => o.status === 'delivered' || o.status === 'completed')
    .reduce((sum, order) => sum + order.total, 0);

  if (loading) {
    return (
      <div className="dashboard">
        <div className="loading-container">
          <div className="loading-spinner"></div>
          <p>Loading orders...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard">
      {/* Header */}
      <header className="header">
        <div className="header-content">
          <div className="header-left">
            <h1 className="title">EezySpaza</h1>
            <p className="subtitle">Order Management Dashboard</p>
          </div>
          <div className="header-right">
            {notifications.length > 0 && (
              <div className="notification-badge">
                <span className="badge">{notifications.length}</span>
              </div>
            )}
            <div className="timestamp">
              Last updated: {new Date().toLocaleTimeString()}
            </div>
            <button onClick={fetchOrders} className="btn btn-refresh">
              Refresh
            </button>
          </div>
        </div>
      </header>

      {/* Stats Cards */}
      <div className="container">
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-content">
              <div className="stat-info">
                <p className="stat-label">Total Orders</p>
                <p className="stat-value">{orderStats.total}</p>
              </div>
              <div className="stat-icon">📦</div>
            </div>
          </div>
          
          <div className="stat-card">
            <div className="stat-content">
              <div className="stat-info">
                <p className="stat-label">Pending Orders</p>
                <p className="stat-value pending">{orderStats.pending}</p>
              </div>
              <div className="stat-icon">⏰</div>
            </div>
          </div>
          
          <div className="stat-card">
            <div className="stat-content">
              <div className="stat-info">
                <p className="stat-label">Active Orders</p>
                <p className="stat-value active">
                  {orderStats.confirmed + orderStats.preparing + orderStats.out_for_delivery}
                </p>
              </div>
              <div className="stat-icon">🔄</div>
            </div>
          </div>
          
          <div className="stat-card">
            <div className="stat-content">
              <div className="stat-info">
                <p className="stat-label">Today's Revenue</p>
                <p className="stat-value revenue">R{(totalRevenue || 0).toFixed(2)}</p>
              </div>
              <div className="stat-icon">💰</div>
            </div>
          </div>
        </div>

        {/* Filters and Search */}
        <div className="orders-panel">
          <div className="panel-header">
            <div className="filters">
              <input
                type="text"
                placeholder="Search orders..."
                className="search-input"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              
              <select
                className="filter-select"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
              >
                <option value="all">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="completed">Completed</option>
                <option value="confirmed">Confirmed</option>
                <option value="preparing">Preparing</option>
                <option value="out_for_delivery">Out for Delivery</option>
                <option value="delivered">Delivered</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            
            <p className="results-count">
              Showing {filteredOrders.length} of {orders.length} orders
            </p>
          </div>

          {/* Orders Table */}
          <div className="table-container">
            {filteredOrders.length === 0 ? (
              <div className="no-orders">
                <p>No orders found</p>
              </div>
            ) : (
              <table className="orders-table">
                <thead>
                  <tr>
                    <th>Order Details</th>
                    <th>Customer</th>
                    <th>Items</th>
                    <th>Status</th>
                    <th>Total</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <div className="order-details">
                          <div className="order-id">{order.id}</div>
                          <div className="order-time">{order.orderTime}</div>
                          <div className="order-eta">ETA: {order.estimatedDelivery}</div>
                        </div>
                      </td>
                      <td>
                        <div className="customer-details">
                          <div className="customer-name">{order.customer}</div>
                          {order.email !== 'No email provided' && (
                            <div className="customer-email">{order.email}</div>
                          )}
                          <div className="customer-phone">{order.phone}</div>
                          <div className="customer-address">{order.address}</div>
                        </div>
                      </td>
                      <td>
                        <div className="items-summary">
                          {order.items.slice(0, 2).map((item, idx) => (
                            <div key={idx} className="item-line">
                              {item.name} x{item.quantity}
                            </div>
                          ))}
                          {order.items.length > 2 && (
                            <div className="item-more">+{order.items.length - 2} more</div>
                          )}
                        </div>
                      </td>
                      <td>
                        <span 
                          className="status-badge"
                          style={{
                            backgroundColor: statusConfig[order.status]?.bgColor || '#f3f4f6',
                            color: statusConfig[order.status]?.color || '#6b7280'
                          }}
                        >
                          {statusConfig[order.status]?.label || order.status}
                        </span>
                      </td>
                      <td className="order-total">R{(order.total || 0).toFixed(2)}</td>
                      <td>
                        <div className="actions">
                          <button
                            onClick={() => setSelectedOrder(order)}
                            className="btn btn-view"
                          >
                            View
                          </button>
                          
                          <button
                            onClick={() => sendWhatsAppNotification(order)}
                            className="btn btn-whatsapp"
                          >
                            Notify
                          </button>
                          
                          {order.status !== 'delivered' && order.status !== 'cancelled' && (
                            <select
                              onChange={(e) => updateOrderStatus(order.id, e.target.value)}
                              className="status-select"
                              defaultValue=""
                            >
                              <option value="" disabled>Update Status</option>
                              {Object.keys(statusConfig)
                                .filter(status => status !== order.status && status !== 'cancelled')
                                .map(status => (
                                  <option key={status} value={status}>
                                    {statusConfig[status].label}
                                  </option>
                                ))
                              }
                              <option value="cancelled">Cancel Order</option>
                            </select>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Order Detail Modal and Notifications - rest of the code remains the same */}
      {selectedOrder && (
        <div className="modal-overlay" onClick={() => setSelectedOrder(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Order Details - {selectedOrder.id}</h3>
              <button 
                onClick={() => setSelectedOrder(null)}
                className="close-btn"
              >
                ✕
              </button>
            </div>
            
            <div className="modal-content">
              <div className="modal-grid">
                <div className="modal-section">
                  <h4>Customer Information</h4>
                  <p><strong>Name:</strong> {selectedOrder.customer}</p>
                  {selectedOrder.email !== 'No email provided' && (
                    <p><strong>Email:</strong> {selectedOrder.email}</p>
                  )}
                  <p><strong>Phone:</strong> {selectedOrder.phone}</p>
                  <p><strong>Address:</strong> {selectedOrder.address}</p>
                </div>
                
                <div className="modal-section">
                  <h4>Order Information</h4>
                  <p><strong>Order Time:</strong> {selectedOrder.orderTime}</p>
                  <p><strong>ETA:</strong> {selectedOrder.estimatedDelivery}</p>
                  <p><strong>Status:</strong> 
                    <span 
                      className="status-badge"
                      style={{
                        backgroundColor: statusConfig[selectedOrder.status]?.bgColor,
                        color: statusConfig[selectedOrder.status]?.color,
                        marginLeft: '10px'
                      }}
                    >
                      {statusConfig[selectedOrder.status]?.label || selectedOrder.status}
                    </span>
                  </p>
                </div>
              </div>
              
              <div className="modal-section">
                <h4>Order Items</h4>
                <table className="items-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Qty</th>
                      <th>Price</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedOrder.items.map((item, index) => (
                      <tr key={index}>
                        <td>{item.name}</td>
                        <td>{item.quantity}</td>
                        <td>R{(item.price || 0).toFixed(2)}</td>
                        <td>R{((item.quantity * item.price) || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                    <tr className="total-row">
                      <td colSpan="3"><strong>Total:</strong></td>
                      <td><strong>R{(selectedOrder.total || 0).toFixed(2)}</strong></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
            
            <div className="modal-footer">
              <button
                onClick={() => sendWhatsAppNotification(selectedOrder)}
                className="btn btn-whatsapp"
              >
                Send WhatsApp Update
              </button>
              <button
                onClick={() => setSelectedOrder(null)}
                className="btn btn-secondary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notifications */}
      {notifications.length > 0 && (
        <div className="notifications">
          {notifications.slice(-3).map((notification) => (
            <div key={notification.id} className="notification">
              <div className="notification-content">
                <div className="notification-text">
                  <p className="notification-message">{notification.message}</p>
                  <p className="notification-time">{notification.time}</p>
                </div>
                <button
                  onClick={() => setNotifications(prev => prev.filter(n => n.id !== notification.id))}
                  className="notification-close"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default EezySpazaDashboard;